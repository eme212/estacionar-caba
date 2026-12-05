import type { ParkingStatus } from '@estacionar-caba/shared';

export const STATUS_COLORS: Record<ParkingStatus, string> = {
  ALLOWED: '#16a34a',
  METERED: '#7c3aed',
  CONDITIONAL: '#d97706',
  FORBIDDEN: '#dc2626',
  OUTSIDE_CABA: '#64748b',
};
