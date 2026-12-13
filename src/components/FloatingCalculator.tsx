import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Delete, GripHorizontal, Minus, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  evaluateExpression,
  formatCalculatorExpressionDisplay,
  formatCalculatorNumber,
  normalizeResultForPesoInput,
  toggleLastOperandSign,
} from '../utils/calculatorEngine';

const CALC_STATE_KEY = 'peso_ledger_calc_state_v1';
const CALC_POS_KEY = 'peso_ledger_calc_pos_v1';

interface SavedCalcState {
  expression: string;
  evaluatedResult: string | null;
  justEvaluated: boolean;
}

interface CalcPosition {
  x: number;
  y: number;
}

function loadSavedCalcState(): SavedCalcState {
  try {
    const raw = localStorage.getItem(CALC_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedCalcState>;
      return {
        expression: typeof parsed.expression === 'string' ? parsed.expression : '',
        evaluatedResult:
          typeof parsed.evaluatedResult === 'string' ? parsed.evaluatedResult : null,
        justEvaluated: Boolean(parsed.justEvaluated),
      };
    }
  } catch {
    // Ignore
  }
  return { expression: '', evaluatedResult: null, justEvaluated: false };
}

function loadSavedPosition(): CalcPosition | null {
  try {
    const raw = localStorage.getItem(CALC_POS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CalcPosition>;
      if (typeof p.x === 'number' && typeof p.y === 'number') {
        return { x: p.x, y: p.y };
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

function clampPosition(pos: CalcPosition, width: number, height: number): CalcPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  return {
    x: Math.min(Math.max(8, pos.x), maxX),
    y: Math.min(Math.max(8, pos.y), maxY),
  };
}

export function FloatingCalculator() {
  const { calcMode, setCalcMode, applyCalculatorResultToTarget } = useFinance();

  const [calcState, setCalcState] = useState<SavedCalcState>(() => loadSavedCalcState());
  const [errorText, setErrorText] = useState<string | null>(null);
  const [feedbackText, setFeedbackText] = useState<string | null>(null);

  const [position, setPosition] = useState<CalcPosition | null>(() => loadSavedPosition());
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const windowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CALC_STATE_KEY, JSON.stringify(calcState));
    } catch {
      // Ignore
    }
  }, [calcState]);

  useEffect(() => {
    if (!position) return;
    try {
      localStorage.setItem(CALC_POS_KEY, JSON.stringify(position));
    } catch {
      // Ignore
    }
  }, [position]);

  // Keep dragged position inside viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      if (!position) return;
      const w = calcMode === 'expanded' ? 320 : 52;
      const h = calcMode === 'expanded' ? 460 : 52;
      setPosition((prev) => (prev ? clampPosition(prev, w, h) : null));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [position, calcMode]);

  const livePreview = useMemo(() => {
    if (!calcState.expression) return { ok: true, value: '0' };
    return evaluateExpression(calcState.expression);
  }, [calcState.expression]);

  const activeResultValue = useMemo(() => {
    if (calcState.evaluatedResult !== null) return calcState.evaluatedResult;
    if (livePreview.ok && livePreview.value !== undefined) return livePreview.value;
    // Fallback to last valid number if trailing operator
    const trimmed = calcState.expression.replace(/[+\-*/]+$/, '');
    if (!trimmed) return '0';
    const res = evaluateExpression(trimmed);
    return res.ok && res.value !== undefined ? res.value : null;
  }, [calcState, livePreview]);

  const clearFeedback = useCallback(() => {
    setErrorText(null);
    setFeedbackText(null);
  }, []);

  const handleClearAll = useCallback(() => {
    clearFeedback();
    setCalcState({ expression: '', evaluatedResult: null, justEvaluated: false });
  }, [clearFeedback]);

  const handleDigit = useCallback(
    (digit: string) => {
      clearFeedback();
      setCalcState((prev) => {
        const base = prev.justEvaluated ? '' : prev.expression;
        // Prevent multiple leading zeros on current operand
        const match = base.match(/(?:^|[+\-*/])(0)$/);
        if (match && digit !== '.') {
          return {
            expression: base.slice(0, -1) + digit,
            evaluatedResult: null,
            justEvaluated: false,
          };
        }
        return {
          expression: base + digit,
          evaluatedResult: null,
          justEvaluated: false,
        };
      });
    },
    [clearFeedback]
  );

  const handleDecimal = useCallback(() => {
    clearFeedback();
    setCalcState((prev) => {
      const base = prev.justEvaluated ? '' : prev.expression;
      const lastSegment = base.split(/[+\-*/]/).pop() ?? '';
      if (lastSegment.includes('.')) return prev;
      const addition = lastSegment === '' || lastSegment === '-' ? '0.' : '.';
      return {
        expression: base + addition,
        evaluatedResult: null,
        justEvaluated: false,
      };
    });
  }, [clearFeedback]);

  const handleOperator = useCallback(
    (op: '+' | '-' | '*' | '/') => {
      clearFeedback();
      setCalcState((prev) => {
        if (prev.justEvaluated && prev.evaluatedResult !== null) {
          return {
            expression: prev.evaluatedResult + op,
            evaluatedResult: null,
            justEvaluated: false,
          };
        }
        const expr = prev.expression;
        if (!expr) {
          if (op === '-') {
            return { expression: '-', evaluatedResult: null, justEvaluated: false };
          }
          return { expression: '0' + op, evaluatedResult: null, justEvaluated: false };
        }
        if (expr === '-') return prev;
        if (/[+\-*/%]$/.test(expr) && !expr.endsWith('%')) {
          return {
            expression: expr.slice(0, -1) + op,
            evaluatedResult: null,
            justEvaluated: false,
          };
        }
        return {
          expression: expr + op,
          evaluatedResult: null,
          justEvaluated: false,
        };
      });
    },
    [clearFeedback]
  );

  const handlePercent = useCallback(() => {
    clearFeedback();
    setCalcState((prev) => {
      if (prev.justEvaluated && prev.evaluatedResult !== null) {
        const res = evaluateExpression(`${prev.evaluatedResult}%`);
        if (res.ok && res.value !== undefined) {
          return {
            expression: res.value,
            evaluatedResult: res.value,
            justEvaluated: true,
          };
        }
        return prev;
      }
      if (!prev.expression || /[+\-*/%]$/.test(prev.expression)) return prev;
      return {
        expression: prev.expression + '%',
        evaluatedResult: null,
        justEvaluated: false,
      };
    });
  }, [clearFeedback]);

  const handleToggleSign = useCallback(() => {
    clearFeedback();
    setCalcState((prev) => {
      if (prev.justEvaluated && prev.evaluatedResult !== null) {
        const toggled = prev.evaluatedResult.startsWith('-')
          ? prev.evaluatedResult.slice(1)
          : prev.evaluatedResult === '0'
          ? '0'
          : `-${prev.evaluatedResult}`;
        return {
          expression: toggled,
          evaluatedResult: toggled,
          justEvaluated: true,
        };
      }
      return {
        expression: toggleLastOperandSign(prev.expression),
        evaluatedResult: null,
        justEvaluated: false,
      };
    });
  }, [clearFeedback]);

  const handleBackspace = useCallback(() => {
    clearFeedback();
    setCalcState((prev) => {
      if (prev.justEvaluated) {
        return {
          expression: prev.evaluatedResult ? prev.evaluatedResult.slice(0, -1) : '',
          evaluatedResult: null,
          justEvaluated: false,
        };
      }
      return {
        expression: prev.expression.slice(0, -1),
        evaluatedResult: null,
        justEvaluated: false,
      };
    });
  }, [clearFeedback]);

  const handleEquals = useCallback(() => {
    setFeedbackText(null);
    if (!calcState.expression) {
      setCalcState({ expression: '0', evaluatedResult: '0', justEvaluated: true });
      return;
    }
    const res = evaluateExpression(calcState.expression);
    if (!res.ok || res.value === undefined) {
      setErrorText(res.error ?? 'Invalid expression');
      return;
    }
    setErrorText(null);
    setCalcState({
      expression: calcState.expression,
      evaluatedResult: res.value,
      justEvaluated: true,
    });
  }, [calcState.expression]);

  const handleUseResult = useCallback(() => {
    setErrorText(null);
    setFeedbackText(null);

    let rawVal = activeResultValue;
    if (calcState.expression && !calcState.justEvaluated) {
      const evalRes = evaluateExpression(calcState.expression);
      if (evalRes.ok && evalRes.value !== undefined) {
        rawVal = evalRes.value;
        setCalcState({
          expression: calcState.expression,
          evaluatedResult: evalRes.value,
          justEvaluated: true,
        });
      }
    }

    if (!rawVal) {
      setErrorText('Complete the calculation first.');
      return;
    }

    const pesoStr = normalizeResultForPesoInput(rawVal);
    if (!pesoStr) {
      setErrorText('Result must be greater than ₱0.00 to use as an amount.');
      return;
    }

    const res = applyCalculatorResultToTarget(pesoStr);
    if (!res.ok) {
      setFeedbackText(res.message ?? 'Open an Income, Expense, or Future Expense form first.');
      return;
    }
    setFeedbackText(`Inserted ₱${pesoStr} into ${res.targetLabel}`);
  }, [activeResultValue, calcState, applyCalculatorResultToTarget]);

  // Keyboard support when expanded (and user is not typing in another form input)
  useEffect(() => {
    if (calcMode !== 'expanded') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const insideCalculator =
        target && windowRef.current ? windowRef.current.contains(target) : false;

      if (!insideCalculator && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        handleDecimal();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        handleOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleClearAll();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setCalcMode('minimized');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    calcMode,
    handleDigit,
    handleDecimal,
    handleOperator,
    handlePercent,
    handleEquals,
    handleBackspace,
    handleClearAll,
    setCalcMode,
  ]);

  // Pointer dragging
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      const dx = e.clientX - origin.pointerX;
      const dy = e.clientY - origin.pointerY;
      if (!origin.moved && Math.hypot(dx, dy) > 4) {
        origin.moved = true;
      }
      if (!origin.moved) return;

      const w = calcMode === 'expanded' ? (windowRef.current?.offsetWidth ?? 320) : 52;
      const h = calcMode === 'expanded' ? (windowRef.current?.offsetHeight ?? 440) : 52;
      setPosition(clampPosition({ x: origin.startX + dx, y: origin.startY + dy }, w, h));
    };

    const onPointerUp = () => {
      dragOriginRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [calcMode]);

  const startDrag = (e: React.PointerEvent, fallbackWidth: number, fallbackHeight: number) => {
    // Ignore drags triggered from buttons inside header
    if ((e.target as HTMLElement).closest('button[data-no-drag="true"]')) return;
    const rect = (e.currentTarget.closest('[data-calc-root]') as HTMLElement | null)?.getBoundingClientRect();
    const startX =
      position?.x ?? rect?.left ?? Math.max(8, window.innerWidth - fallbackWidth - 20);
    const startY =
      position?.y ?? rect?.top ?? Math.max(8, window.innerHeight - fallbackHeight - 20);
    dragOriginRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX,
      startY,
      moved: false,
    };
  };

  if (calcMode === 'hidden') return null;

  if (calcMode === 'minimized') {
    return (
      <div
        data-calc-root
        style={{ right: '20px', bottom: '20px' }}
        className="fixed z-40 transition-transform duration-150 ease-out"
      >
        <button
          type="button"
          onClick={() => setCalcMode('expanded')}
          aria-label="Open calculator"
          title="Open calculator"
          className="w-13 h-13 rounded-full bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white shadow-lg border border-teal-600/20 flex items-center justify-center cursor-pointer active:scale-95 transition-all duration-150"
        >
          <Calculator className="w-5 h-5" />
        </button>
      </div>
    );
  }

  const expandedClamped = position ? clampPosition(position, 320, 450) : null;
  const expandedStyle: React.CSSProperties = expandedClamped
    ? { left: `${expandedClamped.x}px`, top: `${expandedClamped.y}px` }
    : { right: '20px', bottom: '20px' };

  const displayMain = errorText
    ? errorText
    : activeResultValue !== null
    ? formatCalculatorNumber(activeResultValue)
    : '0';

  const displayExpression = calcState.expression
    ? formatCalculatorExpressionDisplay(calcState.expression)
    : '0';

  return (
    <div
      ref={windowRef}
      data-calc-root
      data-testid="floating-calculator"
      style={expandedStyle}
      role="region"
      aria-label="Floating calculator"
      tabIndex={-1}
      className="fixed z-40 w-80 max-w-[calc(100vw-1rem)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden transition-opacity duration-150"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => startDrag(e, 320, 450)}
        className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 cursor-move select-none touch-none"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <GripHorizontal className="w-4 h-4 text-slate-400" />
          <span>Calculator</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-no-drag="true"
            onClick={() => setCalcMode('minimized')}
            aria-label="Minimize calculator"
            title="Minimize calculator"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-no-drag="true"
            onClick={() => setCalcMode('hidden')}
            aria-label="Close calculator"
            title="Hide calculator"
            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/50"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Display */}
      <div className="px-4 pt-3 pb-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 text-right">
        <div
          data-testid="calc-expression"
          className="text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate min-h-4"
        >
          {displayExpression}
        </div>
        <div
          data-testid="calc-display"
          className={`mt-1 font-mono-num font-bold tracking-tight truncate ${
            errorText
              ? 'text-base text-red-600 dark:text-red-400'
              : 'text-2xl text-slate-900 dark:text-white'
          }`}
        >
          {displayMain}
        </div>
        {feedbackText && (
          <p className="mt-1 text-[11px] text-teal-700 dark:text-teal-400 text-left truncate">
            {feedbackText}
          </p>
        )}
      </div>

      {/* Keypad */}
      <div className="p-3 space-y-2 bg-white dark:bg-slate-900">
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={handleClearAll}
            className="h-10 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400"
          >
            AC
          </button>
          <button
            type="button"
            onClick={handleToggleSign}
            aria-label="Toggle positive or negative"
            className="h-10 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            +/-
          </button>
          <button
            type="button"
            onClick={handlePercent}
            aria-label="Percent"
            className="h-10 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            %
          </button>
          <button
            type="button"
            onClick={() => handleOperator('/')}
            aria-label="Divide"
            className="h-10 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/70 text-base font-semibold text-teal-800 dark:text-teal-300"
          >
            ÷
          </button>

          {['7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-sm font-mono-num font-semibold text-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('*')}
            aria-label="Multiply"
            className="h-10 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/70 text-base font-semibold text-teal-800 dark:text-teal-300"
          >
            ×
          </button>

          {['4', '5', '6'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-sm font-mono-num font-semibold text-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('-')}
            aria-label="Subtract"
            className="h-10 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/70 text-base font-semibold text-teal-800 dark:text-teal-300"
          >
            -
          </button>

          {['1', '2', '3'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-sm font-mono-num font-semibold text-slate-900 dark:text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleOperator('+')}
            aria-label="Add"
            className="h-10 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900/70 text-base font-semibold text-teal-800 dark:text-teal-300"
          >
            +
          </button>

          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-sm font-mono-num font-semibold text-slate-900 dark:text-white"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleDecimal}
            className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 text-sm font-mono-num font-semibold text-slate-900 dark:text-white"
          >
            .
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Delete last digit"
            className="h-10 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200"
          >
            <Delete className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleEquals}
            aria-label="Equals"
            className="h-10 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-base font-semibold text-white"
          >
            =
          </button>
        </div>

        <button
          type="button"
          onClick={handleUseResult}
          className="w-full py-2 rounded-lg border border-teal-700/30 dark:border-teal-500/40 bg-teal-50/70 hover:bg-teal-100/80 dark:bg-teal-950/40 dark:hover:bg-teal-900/50 text-xs font-semibold text-teal-800 dark:text-teal-300 transition-colors"
        >
          Use Result
        </button>
      </div>
    </div>
  );
}
