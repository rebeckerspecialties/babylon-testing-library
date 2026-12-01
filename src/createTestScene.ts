import {
    NullEngine,
    type NullEngineOptions,
} from '@babylonjs/core/Engines/nullEngine';
import { Scene, type SceneOptions } from '@babylonjs/core/scene';

/** A headless Babylon scene for unit tests, plus a paired disposer. */
export interface TestScene {
    /** A `NullEngine` — no GL context, no canvas, no render loop. */
    readonly engine: NullEngine;
    /** A `Scene` attached to {@link engine}. */
    readonly scene: Scene;
    /**
     * Dispose the scene, then the engine — idempotent and throw-safe so
     * `EngineStore.Instances` never leaks even if `scene.dispose()` throws or
     * a test disposes early. Call once from `afterEach`.
     */
    dispose(): void;
}

/**
 * Create an isolated headless Babylon scene for a single unit test.
 *
 * Prefer one `createTestScene()` per test (`beforeEach` / `afterEach`) over
 * sharing a single `NullEngine` in `beforeAll`: shared engines leak cached
 * shaders, observables, and `EngineStore.LastCreatedScene` state across tests
 * and make test-order bugs hard to diagnose.
 *
 * ```ts
 * let scene: Scene;
 * let dispose: () => void;
 * beforeEach(() => {
 *     ({ scene, dispose } = createTestScene());
 * });
 * afterEach(() => dispose());
 * ```
 *
 * @param sceneOptions forwarded verbatim to the `Scene` constructor — e.g.
 *   `createTestScene({ useClonedMeshMap: true })`.
 * @param engineOptions forwarded verbatim to the `NullEngine` constructor.
 */
export const createTestScene = (
    sceneOptions?: SceneOptions,
    engineOptions?: NullEngineOptions
): TestScene => {
    const engine = new NullEngine(engineOptions);
    const scene = new Scene(engine, sceneOptions);
    let disposed = false;

    return {
        engine,
        scene,
        dispose: () => {
            if (disposed) {
                return;
            }
            disposed = true;
            let sceneError: unknown;
            let hasSceneError = false;
            try {
                if (!scene.isDisposed) {
                    scene.dispose();
                }
            } catch (err) {
                sceneError = err;
                hasSceneError = true;
                // Detach the failed scene so engine.dispose() does not
                // re-invoke the throwing scene.dispose() and abort before
                // removing this NullEngine from EngineStore.Instances.
                const index = engine.scenes.indexOf(scene);
                if (index !== -1) {
                    engine.scenes.splice(index, 1);
                }
            } finally {
                engine.dispose();
            }
            if (hasSceneError) {
                throw sceneError;
            }
        },
    };
};
