import { doualaDay, MONTHLY_CAP } from './bonus-core';
import { databasePool } from './database';
import { DAILY_LOGIN_REWARD } from './pricing';
import { isExpoToken, sendToTokens } from './push';
import { pickReminder, slotAt } from './reminders-core';

// Daily reminders (module 42), sent by the VPS cron of the job alerts: up to two a day, only to
// students who have not opened the app that day, on phones that accept notifications. They are
// not kept in the bell: opening the app is all they ask for.
// The longer a student stays away, the fewer they get (see FREQUENCY), so they do not uninstall.

const MAX_PER_RUN = 500;
/** No reminder right after another notification. */
const QUIET_HOURS_AFTER_PUSH = 2;
/** An evening reminder must not arrive the next morning on a phone that was off. */
const TTL_SECONDS = 3 * 60 * 60;

// inactive = days since the last visit. Up to 7: both slots. 8 to 14: evening.
// 15 to 30: Tuesday and Friday evening. 31 to 90: Monday evening. Then nothing.
const FREQUENCY = `(
  c.inactive <= 7
  or ($2 = 'evening' and (
    c.inactive <= 14
    or (c.inactive <= 30 and extract(isodow from $1::date) in (2, 5))
    or (c.inactive between 31 and 90 and extract(isodow from $1::date) = 1)
  ))
)`;

/** Consecutive days of visits ending today or yesterday; 0 when the streak is broken. */
const streakSql = (user: string, day: string) => `(
  select count(*)::int from (
    select v.day, row_number() over (order by v.day desc)::int as n, max(v.day) over () as latest
      from public.app_daily_visits v where v.user_id = ${user} and v.day <= ${day}
  ) d where d.latest >= ${day} - 1 and d.day + d.n = d.latest + 1
)`;

const CANDIDATES = `
  with candidates as (
    select u.id, u.better_auth_user_id,
           $1::date - greatest(
             (select max(v.day) from public.app_daily_visits v where v.user_id = u.id),
             (select max((s."updatedAt" at time zone 'Africa/Douala')::date) from public.session s where s."userId" = u.better_auth_user_id),
             (u.created_at at time zone 'Africa/Douala')::date
           ) as inactive
      from public.app_users u
      left join public."user" bu on bu.id = u.better_auth_user_id
     where u.role = 'student' and u.reminders_enabled and coalesce(bu.banned, false) = false
       and exists (select 1 from public.app_user_push_tokens p where p.user_id = u.id)
       and not exists (select 1 from public.app_daily_visits v where v.user_id = u.id and v.day = $1::date)
       and not exists (select 1 from public.app_reminders r where r.user_id = u.id and r.day = $1::date and r.slot = $2)
       and not exists (select 1 from public.app_notifications n
                        where n.user_id = u.id and n.created_at > now() - make_interval(hours => $3))
  )
  select c.id::text as user_id, c.inactive,
         ${streakSql('c.id', '$1::date')} as streak,
         (select array_agg(p.push_token) from public.app_user_push_tokens p where p.user_id = c.id) as tokens,
         (select count(*)::int from public.stage_jobs j
           where j.status = 'published' and (j.expires_at is null or j.expires_at > now())
             and (j.created_at at time zone 'Africa/Douala')::date > $1::date - c.inactive) as new_offers,
         (select d.title from public.app_documents d
           where d.user_id = c.id and d.updated_at < now() - interval '2 days' and d.updated_at > now() - interval '60 days'
           order by d.updated_at desc limit 1) as document_title,
         (select coalesce(sum(t.amount_coins), 0)::int from public.app_wallet_transactions t
           where t.user_id = c.id and t.type = 'bonus' and t.status = 'success'
             and t.reference_id like 'daily-%:' || to_char($1::date, 'YYYY-MM') || '-%') as month_earned,
         exists (select 1 from public.stage_students s where s.app_user_id = c.id and cardinality(s.skills) > 0) as has_skills,
         exists (select 1 from public.stage_applications a join public.stage_students s on s.id = a.student_id
                  where s.app_user_id = c.id) as has_applied,
         (select array_agg(r.message_key order by r.created_at desc) from (
            select message_key, created_at from public.app_reminders where user_id = c.id order by created_at desc limit 12
          ) r) as recent_keys
    from candidates c
   where ${FREQUENCY}
   order by c.inactive, c.id
   limit $4`;

type CandidateRow = {
  user_id: string;
  inactive: number;
  streak: number;
  tokens: string[] | null;
  new_offers: number;
  document_title: string | null;
  month_earned: number;
  has_skills: boolean;
  has_applied: boolean;
  recent_keys: string[] | null;
};

export type RemindersResult = { slot: string | null; reminders: number; delivered: number };

export const runDailyReminders = async (now: Date = new Date()): Promise<RemindersResult> => {
  const slot = slotAt(now);
  if (!slot) return { slot: null, reminders: 0, delivered: 0 };
  const day = doualaDay(now);
  const dayNumber = Math.floor(Date.parse(day) / 86_400_000);
  const { rows } = await databasePool.query<CandidateRow>(CANDIDATES, [day, slot, QUIET_HOURS_AFTER_PUSH, MAX_PER_RUN]);

  let reminders = 0;
  let delivered = 0;
  const remind = async (row: CandidateRow) => {
    const tokens = (row.tokens ?? []).filter(isExpoToken);
    if (!tokens.length) return;
    const message = pickReminder(
      slot,
      {
        streak: row.streak,
        inactiveDays: row.inactive,
        newOffers: row.new_offers,
        documentTitle: row.document_title,
        coins: row.month_earned + DAILY_LOGIN_REWARD <= MONTHLY_CAP ? DAILY_LOGIN_REWARD : 0,
        hasSkills: row.has_skills,
        hasApplied: row.has_applied,
      },
      row.recent_keys ?? [],
      dayNumber,
    );
    // Claimed before sending: two runs at the same time never send it twice.
    const claimed = await databasePool.query(
      `insert into public.app_reminders (user_id, day, slot, message_key) values ($1, $2, $3, $4)
       on conflict do nothing returning user_id`,
      [row.user_id, day, slot, message.key],
    );
    if (!claimed.rows.length) return;
    reminders += 1;
    const report = await sendToTokens(tokens, {
      title: message.title,
      body: message.body,
      data: { type: 'reminder', screen: message.screen, key: message.key },
      ttlSeconds: TTL_SECONDS,
    });
    delivered += report.delivered;
  };
  for (let i = 0; i < rows.length; i += 20) {
    await Promise.all(
      rows.slice(i, i + 20).map((row) =>
        remind(row).catch((error) => console.error('[reminders] failed:', error instanceof Error ? error.message : 'error')),
      ),
    );
  }
  return { slot, reminders, delivered };
};

/** The student opened the app today. Best effort: never fails the request that carries it. */
export const recordVisit = async (userId: string): Promise<void> => {
  await databasePool
    .query('insert into public.app_daily_visits (user_id, day) values ($1, $2) on conflict do nothing', [userId, doualaDay()])
    .catch((error) => console.error('[reminders] visit not recorded:', error instanceof Error ? error.message : 'error'));
};

export const visitStreak = async (userId: string): Promise<number> => {
  const { rows } = await databasePool.query<{ streak: number }>(`select ${streakSql('$1::uuid', '$2::date')} as streak`, [userId, doualaDay()]);
  return Number(rows[0]?.streak ?? 0);
};

export const remindersEnabled = async (userId: string): Promise<boolean> => {
  const { rows } = await databasePool.query<{ reminders_enabled: boolean }>(
    'select reminders_enabled from public.app_users where id = $1',
    [userId],
  );
  return rows[0]?.reminders_enabled ?? true;
};

export const setRemindersEnabled = async (userId: string, enabled: boolean): Promise<void> => {
  await databasePool.query('update public.app_users set reminders_enabled = $2 where id = $1', [userId, enabled]);
};
