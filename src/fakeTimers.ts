/**
 * Internal fake-timer plumbing shared by the real-time wait helpers.
 *
 * Detection inspects the installed timer functions themselves: modern
 * (@sinonjs/fake-timers) fake timers tag the replacement `setTimeout` with a
 * `clock` property, and legacy jest fake timers replace it with a jest mock.
 * `globalThis.jest` must never be used for this — the `jest` object is
 * injected per-module by the jest runtime and is not a true global under
 * Jest 30, so a `globalThis.jest` guard silently takes the wrong branch.
 */

// The jest runtime injects a module-scoped `jest` object into every module it
// loads (including dependencies); outside jest the identifier is undefined.
declare const jest:
    | {
          advanceTimersByTime?: (ms: number) => void;
          getRealSystemTime?: () => number;
      }
    | undefined;

type RealSetTimeout = (callback: () => void, ms?: number) => unknown;
type RealClearTimeout = (id: unknown) => void;

type FakeClock = {
    tick: (ms: number) => unknown;
    _setTimeout?: RealSetTimeout;
    _clearTimeout?: RealClearTimeout;
    _Date?: { now: () => number };
};

// Captured at module load, normally before any test installs fake timers.
// Modern fake timers replace the global `Date` and `setTimeout` rather than
// mutating them, so references captured here keep reading the host clock and
// scheduling real macrotasks even while the globals are faked.
const capturedDateNow = Date.now;
const capturedSetTimeout = setTimeout as unknown as RealSetTimeout;
const capturedClearTimeout = clearTimeout as unknown as RealClearTimeout;

const getFakeClock = (): FakeClock | undefined => {
    if (!Object.prototype.hasOwnProperty.call(setTimeout, 'clock')) {
        return undefined;
    }
    const { clock } = setTimeout as unknown as { clock?: FakeClock };
    return typeof clock?.tick === 'function' ? clock : undefined;
};

const legacyTimersAreMocked = (): boolean =>
    (setTimeout as unknown as { _isMockFunction?: boolean })._isMockFunction ===
    true;

export const timersAreFaked = (): boolean =>
    getFakeClock() !== undefined || legacyTimersAreMocked();

/**
 * Returns host `setTimeout`/`clearTimeout` functions that bypass fake timers,
 * or `undefined` if fake timers were installed before this module loaded AND
 * the fake clock does not expose its saved originals.
 */
const getRealTimerFns = ():
    | { setTimeout: RealSetTimeout; clearTimeout: RealClearTimeout }
    | undefined => {
    const currentSetTimeout = setTimeout as unknown as RealSetTimeout;
    const currentClearTimeout = clearTimeout as unknown as RealClearTimeout;
    if (!timersAreFaked()) {
        return {
            setTimeout: currentSetTimeout,
            clearTimeout: currentClearTimeout,
        };
    }
    if (capturedSetTimeout !== currentSetTimeout) {
        return {
            setTimeout: capturedSetTimeout,
            clearTimeout: capturedClearTimeout,
        };
    }
    const clock = getFakeClock();
    if (typeof clock?._setTimeout === 'function') {
        return {
            setTimeout: clock._setTimeout,
            clearTimeout:
                typeof clock._clearTimeout === 'function'
                    ? clock._clearTimeout
                    : capturedClearTimeout,
        };
    }
    return undefined;
};

/**
 * Real wall-clock now, immune to fake timers. Modern fake timers replace
 * `Date` itself, so `Date.now()` reads the fake clock;
 * `jest.getRealSystemTime()` always reads the host clock. Outside jest (or
 * when fake timers were installed before module load), sinon's saved `_Date`
 * or the `Date.now` captured at module load serves the same purpose.
 */
export const realNow = (): number => {
    if (
        typeof jest !== 'undefined' &&
        typeof jest?.getRealSystemTime === 'function'
    ) {
        return jest.getRealSystemTime();
    }
    const clockDateNow = getFakeClock()?._Date?.now;
    if (typeof clockDateNow === 'function') {
        return clockDateNow();
    }
    return capturedDateNow();
};

/**
 * Advances the fake clock, preferring the injected `jest` object (which also
 * covers legacy fake timers and keeps jest's bookkeeping consistent) and
 * falling back to ticking the sinon clock directly so non-jest runners and
 * `injectGlobals: false` setups still advance.
 */
export const advanceFakeTimers = (ms: number): void => {
    if (
        typeof jest !== 'undefined' &&
        typeof jest?.advanceTimersByTime === 'function'
    ) {
        jest.advanceTimersByTime(ms);
        return;
    }
    getFakeClock()?.tick(ms);
};

/**
 * Schedules a cancellable host-timer sleep (`clearTimeout` prevents open-handle
 * warnings when raced against a faster promise).
 */
export const realSleep = (
    ms: number
): { promise: Promise<void>; cancel: () => void } => {
    const timers = getRealTimerFns();
    if (!timers) {
        return {
            promise: yieldRealMacrotask(),
            cancel: () => undefined,
        };
    }

    let handle: unknown;
    const promise = new Promise<void>((resolve) => {
        handle = timers.setTimeout.call(
            globalThis,
            () => {
                handle = undefined;
                resolve();
            },
            Math.max(0, ms)
        );
    });

    return {
        promise,
        cancel: () => {
            if (handle !== undefined) {
                timers.clearTimeout.call(globalThis, handle);
                handle = undefined;
            }
        },
    };
};

/**
 * Yields one REAL macrotask so the event loop can service genuine async work
 * (socket, file, worker, and IndexedDB I/O) between fake-clock advances.
 *
 * Always prefers a host `setTimeout(..., 0)` (~1ms turn in Node and jsdom)
 * over `MessageChannel`: `MessageChannel.postMessage` fires on the next tick
 * at >100,000 iterations/sec in Node, spinning the CPU, churning GC, and
 * advancing the fake clock by thousands of fake seconds while waiting 100ms
 * for a single HTTP or file load. A real timer enters the host's timer and
 * I/O poll phases cleanly (~90 turns per 100ms) so genuine I/O progresses
 * without starving or running away the fake clock.
 *
 * Falls back to `MessageChannel` only when fake timers were installed before
 * this module loaded and no host `setTimeout` is recoverable, and finally to
 * a microtask yield if neither exists.
 */
export const yieldRealMacrotask = (): Promise<void> => {
    const timers = getRealTimerFns();
    if (timers) {
        return new Promise((resolve) => {
            timers.setTimeout.call(globalThis, () => resolve(), 0);
        });
    }

    if (typeof MessageChannel === 'function') {
        return new Promise((resolve) => {
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
                channel.port1.close();
                channel.port2.close();
                resolve();
            };
            channel.port2.postMessage(undefined);
        });
    }

    return Promise.resolve();
};
