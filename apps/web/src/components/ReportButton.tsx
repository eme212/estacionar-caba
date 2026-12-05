import type { ParkingCheckResponse } from '@estacionar-caba/shared';

interface ReportButtonProps {
  data: ParkingCheckResponse;
  className?: string;
}

const GITHUB_ISSUES_NEW_URL =
  'https://github.com/eme212/estacionar-caba/issues/new';

export function buildReportIssueUrl(data: ParkingCheckResponse): string {
  const streetInfo = data.primarySide
    ? `${data.primarySide.streetName} ${data.primarySide.addressRange}`.trim()
    : 'Fuera de CABA';

  const title = `Error en cuadra: ${streetInfo}`;
  const meteredSource = data.primarySide?.meteredSource ?? null;

  const body = [
    `Calle y altura: ${streetInfo}`,
    `Lat: ${data.query.lat}`,
    `Lng: ${data.query.lng}`,
    `Vehículo: ${data.query.vehicle}`,
    `Evaluado (ISO): ${data.query.evaluatedAtIso}`,
    `Resultado: ${data.headline}`,
    `meteredSource: ${String(meteredSource)}`,
    '',
    'Qué viste en la calle:\n',
  ].join('\n');

  return `${GITHUB_ISSUES_NEW_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export function ReportButton({ data, className }: ReportButtonProps) {
  const issueUrl = buildReportIssueUrl(data);

  return (
    <a
      href={issueUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={
        className ??
        'inline-block text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2 transition-colors'
      }
    >
      ¿Está mal? Reportalo
    </a>
  );
}
