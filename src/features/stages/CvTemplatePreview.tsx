import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { OfficialCvData } from '../../types';
import { findCvTemplate, generateOfficialCvHtml, type CvStyle, type CvTemplateId } from './cvHtml';
import { stitchColors } from '../../theme/stitch';

interface CvTemplatePreviewProps {
  cv: OfficialCvData;
  template: CvTemplateId;
  /** Accent colour, font and spacing chosen by the student. */
  style?: CvStyle | null;
}

// Width of an A4 page in CSS pixels.
const A4_WIDTH_PX = 794;

// The printed HTML, shrunk to the width of the screen: the page keeps its A4
// layout (zoom) and the templates printed with page margins get them back.
const printPaddingFor = (template: CvTemplateId): string | undefined => {
  if (template === 'classic') return '15mm 20mm';
  const def = findCvTemplate(template);
  if (template === 'ats' || def.layoutFamily === 'ats-clean') return '14mm 17mm';
  return undefined;
};
const fitHtmlToWidth = (html: string, width: number, pad?: string): string => {
  const zoom = Math.max(0.2, Math.min(1, width / A4_WIDTH_PX)).toFixed(4);
  const style = `<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html { zoom: ${zoom}; } body { width: 210mm; ${pad ? `padding: ${pad};` : ''} }</style>`;
  return html.replace('</head>', `${style}</head>`);
};

/** Any printable A4 HTML page (CV, cover letter), shrunk to the width it is given. */
export function A4HtmlPreview({ html, padding, title = 'Aperçu' }: { html: string; padding?: string; title?: string }) {
  const [width, setWidth] = useState(0);
  const fitted = width ? fitHtmlToWidth(html, width, padding) : '';
  return (
    <View
      style={{ flex: 1, backgroundColor: stitchColors.white }}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
    >
      {!fitted ? null : Platform.OS === 'web'
        ? React.createElement('iframe', {
            srcDoc: fitted,
            sandbox: '',
            title,
            style: { width: '100%', height: '100%', border: 0, backgroundColor: stitchColors.white },
          })
        : <WebView originWhitelist={['*']} javaScriptEnabled={false} source={{ html: fitted }} style={{ flex: 1, backgroundColor: stitchColors.white }} />}
    </View>
  );
}

// Preview of the exact HTML that is exported to PDF, so what the student sees is what gets printed.
export function CvTemplatePreview({ cv, template, style }: CvTemplatePreviewProps) {
  return <A4HtmlPreview html={generateOfficialCvHtml(cv, template, style)} padding={printPaddingFor(template)} title="Aperçu du CV" />;
}
