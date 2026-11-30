const TRADE_MODES = ['auction', 'agreement', 'pre_listing'] as const;

export type TradeMode = typeof TRADE_MODES[number];

export function isTradeMode(value: unknown): value is TradeMode {
  return TRADE_MODES.some((mode) => mode === value);
}

export const TRADE_MODE_SQL_VALUES = TRADE_MODES.map((mode) => `'${mode}'`).join(', ');
