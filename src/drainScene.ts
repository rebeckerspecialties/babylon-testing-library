import type { Scene } from '@babylonjs/core/scene';

type SceneLike = {
    _isDisposed?: boolean;
    isDisposed?: boolean | (() => boolean);
};

type EngineLike = {
    _isDisposed?: boolean;
};

function shouldSwallowRenderError(err: unknown, scene: Scene): boolean {
    // Swallow errors that arise from legitimate teardown states.
    try {
        const sceneLike = scene as unknown as SceneLike;
        // Real Babylon Scenes expose `isDisposed` as a boolean getter; some
        // mocks expose a method or internal `_isDisposed`. Support all three.
        const isSceneDisposed =
            typeof sceneLike.isDisposed === 'function'
                ? Boolean(sceneLike.isDisposed())
                : Boolean(sceneLike.isDisposed || sceneLike._isDisposed);
        if (isSceneDisposed) {
            return true;
        }

        try {
            const engine = scene.getEngine?.() as unknown as
                | EngineLike
                | undefined;
            if (!engine || Boolean(engine._isDisposed)) {
                return true;
            }
        } catch {
            // If getting the engine itself throws, treat as teardown state.
            return true;
        }
    } catch {
        // If even introspection fails, allow the original error to surface.
    }

    const msg =
        err && typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : '';
    if (/webgl context lost/i.test(msg)) {
        return true;
    }

    return false;
}

export interface DrainSceneOptions {
    /** Number of frames to render (default 60). Always rendered in full; there is no early exit. */
    maxFrames?: number;
}

/**
 * Renders `scene` exactly `maxFrames` times (default 60), awaiting one
 * microtask after each frame so promise continuations queued by render-time
 * observers can run before the next frame.
 *
 * What it does NOT do:
 * - It does not advance or run Jest fake timers. Under fake timers,
 *   timer-driven code moves only when the test advances timers explicitly
 *   (or uses `waitForRealTime` / `waitOrAdvance`).
 * - It does not yield macrotasks. Asset loads, IndexedDB, worker messages,
 *   and network I/O cannot progress while it runs, however many frames it
 *   renders.
 * - It is NOT a "settled" signal. Babylon's `Scene._animate` does not start
 *   its animation clock while the scene has pending data (`scene.isLoading`),
 *   so "drain N frames, then assert an animation finished" passes or fails
 *   depending on whether loads happened to finish first. For I/O-dependent
 *   outcomes, assert inside `waitForRealTime` and render bounded frames in
 *   the callback while `!scene.isLoading`, so each retry gives real I/O a
 *   turn.
 *
 * Render errors caused by teardown (scene or engine disposed) or a lost WebGL
 * context are swallowed; any other render error is rethrown.
 */
export async function drainScene(
    scene: Scene,
    opts: DrainSceneOptions = {}
): Promise<void> {
    const maxFrames = opts.maxFrames ?? 60;

    for (let i = 0; i < maxFrames; i++) {
        try {
            scene.render();
        } catch (err) {
            if (!shouldSwallowRenderError(err, scene)) {
                throw err;
            }
        }
        await Promise.resolve();
    }
}
