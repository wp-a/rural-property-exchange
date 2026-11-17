import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { parsePolygon, renderParcelBoundarySvg } from './gisService.js';

export function summarizeCoords(geojsonStr: string): string {
  try {
    const poly = parsePolygon(geojsonStr);
    const pts = poly.coordinates[0].slice(0, 4);
    return pts.map((p, idx) => `J${idx + 1}(${p[0].toFixed(5)}E,${p[1].toFixed(5)}N)`).join(' → ');
  } catch {
    return 'CGCS2000 空间坐标已备案';
  }
}

export async function buildCertificatePayload(params: {
  certNo: string;
  title: string;
  transferor: string;
  transferee: string;
  amount: number;
  areaInfo: string;
  regionName: string;
  geojson: string;
  issuedAt: string;
}) {
  const coordsSummary = summarizeCoords(params.geojson);
  const verifyHash = crypto
    .createHash('sha256')
    .update(`${params.certNo}|${params.transferor}|${params.transferee}|${params.amount}|${coordsSummary}|${params.issuedAt}`)
    .digest('hex')
    .toUpperCase();

  const baseUrl = (process.env.PUBLIC_BASE_URL || 'https://tokenflux.vip').replace(/\/+$/, '');
  const qrPayload = JSON.stringify({
    certNo: params.certNo,
    title: params.title,
    amount: params.amount,
    region: params.regionName,
    hash: verifyHash.slice(0, 16),
    verifyUrl: `${baseUrl}/api/certificates/verify/${encodeURIComponent(params.certNo)}`,
  });

  const qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 168 });
  const boundarySvg = renderParcelBoundarySvg(params.geojson, '#b91c1c');

  return {
    coordsSummary,
    verifyHash,
    qrPayload,
    qrDataUrl,
    boundarySvg,
  };
}
