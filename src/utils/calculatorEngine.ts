/**
 * Exact-decimal rational calculator engine avoiding IEEE-754 floating-point errors.
 * Supports +, -, ×, ÷, %, unary negation (+/-), decimals, and standard operator precedence.
 */

interface Rational {
  num: bigint;
  den: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0n ? 1n : x;
}

function normalizeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) throw new Error('Cannot divide by zero');
  if (num === 0n) return { num: 0n, den: 1n };
  const sign = den < 0n ? -1n : 1n;
  const n = num * sign;
  const d = den * sign;
  const g = gcd(n, d);
  return { num: n / g, den: d / g };
}

function parseDecimalToRational(token: string): Rational {
  const cleaned = token.trim();
  if (!/^-?\d*(\.\d+)?$|^-?\d+\.?$/.test(cleaned) || cleaned === '' || cleaned === '-' || cleaned === '.') {
    throw new Error('Invalid number');
  }
  const neg = cleaned.startsWith('-');
  const unsigned = neg ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const digits = (wholePart || '0') + fracPart;
  const scale = fracPart.length;
  const num = BigInt(digits) * (neg ? -1n : 1n);
  const den = 10n ** BigInt(scale);
  return normalizeRational(num, den);
}

function addR(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

function subR(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

function mulR(a: Rational, b: Rational): Rational {
  return normalizeRational(a.num * b.num, a.den * b.den);
}

function divR(a: Rational, b: Rational): Rational {
  if (b.num === 0n) throw new Error('Cannot divide by zero');
  return normalizeRational(a.num * b.den, a.den * b.num);
}

export function formatRationalToDecimalString(r: Rational, maxDecimals = 8): string {
  const norm = normalizeRational(r.num, r.den);
  if (norm.num === 0n) return '0';
  const neg = norm.num < 0n;
  const absNum = neg ? -norm.num : norm.num;

  const scale = 10n ** BigInt(maxDecimals);
  // Half-up rounding at maxDecimals
  const scaled = (absNum * scale * 2n + norm.den) / (2n * norm.den);
  const whole = scaled / scale;
  const frac = scaled % scale;

  const fracStr = frac.toString().padStart(maxDecimals, '0').replace(/0+$/, '');
  const prefix = neg && (whole > 0n || frac > 0n) ? '-' : '';
  return fracStr ? `${prefix}${whole}.${fracStr}` : `${prefix}${whole}`;
}

export type CalcToken =
  | { kind: 'num'; value: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' }
  | { kind: 'pct' };

export function tokenizeExpression(expr: string): CalcToken[] {
  const normalized = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '').trim();
  if (!normalized) return [];

  const tokens: CalcToken[] = [];
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === ' ') {
      i += 1;
      continue;
    }

    const prev = tokens[tokens.length - 1];
    const expectsUnaryMinus =
      ch === '-' && (!prev || prev.kind === 'op');

    if ((ch >= '0' && ch <= '9') || ch === '.' || expectsUnaryMinus) {
      let numStr = ch;
      i += 1;
      while (i < normalized.length && ((normalized[i] >= '0' && normalized[i] <= '9') || normalized[i] === '.')) {
        numStr += normalized[i];
        i += 1;
      }
      tokens.push({ kind: 'num', value: numStr });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }

    if (ch === '%') {
      tokens.push({ kind: 'pct' });
      i += 1;
      continue;
    }

    throw new Error('Invalid expression');
  }

  return tokens;
}

export interface EvalResult {
  ok: boolean;
  value?: string;
  error?: string;
}

export function evaluateExpression(expr: string): EvalResult {
  try {
    const rawTokens = tokenizeExpression(expr);
    if (rawTokens.length === 0) return { ok: true, value: '0' };

    // Resolve numbers & postfix '%'
    const items: Array<Rational | '+' | '-' | '*' | '/'> = [];
    for (const tok of rawTokens) {
      if (tok.kind === 'num') {
        items.push(parseDecimalToRational(tok.value));
      } else if (tok.kind === 'pct') {
        const last = items[items.length - 1];
        if (!last || typeof last === 'string') {
          throw new Error('Invalid expression');
        }
        items[items.length - 1] = divR(last, { num: 100n, den: 1n });
      } else {
        const last = items[items.length - 1];
        if (!last || typeof last === 'string') {
          throw new Error('Invalid expression');
        }
        items.push(tok.value);
      }
    }

    const lastItem = items[items.length - 1];
    if (typeof lastItem === 'string') {
      throw new Error('Incomplete expression');
    }

    // Pass 1: * and /
    const afterMulDiv: Array<Rational | '+' | '-'> = [];
    let idx = 0;
    while (idx < items.length) {
      const cur = items[idx];
      if (cur === '*' || cur === '/') {
        const left = afterMulDiv.pop();
        const right = items[idx + 1];
        if (!left || typeof left === 'string' || !right || typeof right === 'string') {
          throw new Error('Invalid expression');
        }
        afterMulDiv.push(cur === '*' ? mulR(left, right) : divR(left, right));
        idx += 2;
      } else {
        afterMulDiv.push(cur);
        idx += 1;
      }
    }

    // Pass 2: + and -
    let acc = afterMulDiv[0];
    if (!acc || typeof acc === 'string') throw new Error('Invalid expression');
    for (let j = 1; j < afterMulDiv.length; j += 2) {
      const op = afterMulDiv[j];
      const rhs = afterMulDiv[j + 1];
      if ((op !== '+' && op !== '-') || !rhs || typeof rhs === 'string') {
        throw new Error('Invalid expression');
      }
      acc = op === '+' ? addR(acc, rhs) : subR(acc, rhs);
    }

    return { ok: true, value: formatRationalToDecimalString(acc) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid expression',
    };
  }
}

/**
 * Formats a plain numeric string (e.g. "12345.67") with thousand separators for display.
 */
export function formatCalculatorNumber(numStr: string): string {
  if (!numStr || numStr === '-') return numStr || '0';
  const neg = numStr.startsWith('-');
  const unsigned = neg ? numStr.slice(1) : numStr;
  const [whole, frac] = unsigned.split('.');
  const formattedWhole = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const prefix = neg ? '-' : '';
  return frac !== undefined ? `${prefix}${formattedWhole}.${frac}` : `${prefix}${formattedWhole}`;
}

export function formatCalculatorExpressionDisplay(expr: string): string {
  return expr
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/(?!^)(?<![+\-*/ ])-/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Toggles the sign of the last numeric operand in an expression string.
 */
export function toggleLastOperandSign(expr: string): string {
  if (!expr) return '-';
  // Match trailing number (possibly preceded by an operator or start)
  const match = expr.match(/^(.*?)((-?\d*\.?\d+))$/);
  if (!match) {
    // Ends with an operator: start a negative number
    if (/[+\-*/]$/.test(expr)) return `${expr}-`;
    return expr;
  }
  const prefix = match[1];
  const num = match[2];
  // Check if '-' belongs to the binary minus operator vs unary negative
  if (num.startsWith('-')) {
    if (prefix === '' || /[+\-*/]$/.test(prefix)) {
      return `${prefix}${num.slice(1)}`;
    }
    // prefix ends with a digit? impossible because greedy .*? stopped before num, unless '-' was binary!
    return `${prefix}+${num.slice(1)}`;
  }
  return `${prefix}-${num}`;
}

/**
 * Converts a calculator numeric string into a clean 2-decimal-place Peso input string.
 */
export function normalizeResultForPesoInput(valueStr: string): string | null {
  const num = Number(valueStr);
  if (!Number.isFinite(num) || num <= 0) return null;
  const rounded = Math.round(num * 100) / 100;
  if (rounded <= 0) return null;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}
