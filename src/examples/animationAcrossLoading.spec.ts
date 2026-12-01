/**
 * Example: settling a Babylon.js animation across concurrent asset loads under
 * fake timers (`scene.isLoading` + `Scene._animate` trap).
 *
 * Why naive tests flake under CI load:
 * 1. Babylon's `Scene._animate()` does NOT start the animation clock while the
 *    scene has pending data (`scene.isLoading === true`, e.g. a GLB or texture
 *    is still loading).
 * 2. `drainScene(scene, { maxFrames: 120 })` only renders frames and awaits
 *    microtasks — it NEVER yields macrotasks, so real I/O cannot finish while
 *    it runs. Under CI load an asset load is still pending when `drainScene`
 *    runs, leaving the animation stuck at frame 0 through all 120 frames.
 * 3. Asserting `expect(scene.getAnimatableByTarget(node)).toBeNull()` can crash
 *    Jest with `RangeError: Invalid string length` on failure because Jest's
 *    diff serializer walks the circular `Animatable` → `Scene` graph. Assert a
 *    boolean (`isAnimating === false`) instead.
 *
 * The stable pattern:
 * - Enable `scene.useConstantAnimationDeltaTime = true` so each rendered frame
 *   advances the animation by a deterministic fixed 16ms step instead of racing
 *   wall-clock time.
 * - Wrap bounded frame renders inside `waitForRealTime`, gating the step loop
 *   on `!scene.isLoading`, so every retry gives genuine I/O a macrotask turn
 *   before playing the animation to completion.
 */
import '@babylonjs/core/Animations/animatable';
import { Animation } from '@babylonjs/core/Animations/animation';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { readFile } from 'fs/promises';
import {
    createTestScene,
    drainScene,
    setupBabylonExpect,
    waitForRealTime,
} from '../index';

setupBabylonExpect();

const TARGET_ROTATION = Quaternion.RotationAxis(Vector3.Forward(), Math.PI / 2);

/** Starts a 1-second (15 frames @ 15fps) quaternion placement animation. */
function startPlacementAnimation(scene: Scene, node: TransformNode): void {
    node.rotationQuaternion = Quaternion.Identity();
    const anim = new Animation(
        'placementRotation',
        'rotationQuaternion',
        15,
        Animation.ANIMATIONTYPE_QUATERNION,
        Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    anim.setKeys([
        { frame: 0, value: Quaternion.Identity() },
        { frame: 15, value: TARGET_ROTATION.clone() },
    ]);
    scene.beginDirectAnimation(node, [anim], 0, 15, false);
}

describe('example: settling animations across scene.isLoading under fake timers', () => {
    let scene: Scene;
    let dispose: () => void;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());
        new FreeCamera('camera', new Vector3(0, 0, -5), scene);
    });

    afterEach(() => {
        jest.useRealTimers();
        dispose();
    });

    it('demonstrates why bare drainScene leaves animations at frame 0 while scene.isLoading is true', async () => {
        jest.useFakeTimers();
        const root = new TransformNode('rootNode', scene);

        // Simulate a pending asset load (same mechanism SceneLoader uses).
        const pendingAsset = {};
        scene.addPendingData(pendingAsset);
        expect(scene.isLoading).toBe(true);

        scene.useConstantAnimationDeltaTime = true;
        startPlacementAnimation(scene, root);

        // Even 120 drained frames cannot start Babylon's animation clock while
        // pending data keeps scene.isLoading === true.
        await drainScene(scene, { maxFrames: 120 });

        expect(scene.getAnimatableByTarget(root) !== null).toBe(true);
        expect(root.rotationQuaternion).toEqualQuaternion(
            Quaternion.Identity()
        );

        scene.removePendingData(pendingAsset);
    });

    it('settles deterministically once real async I/O clears scene.isLoading inside waitForRealTime', async () => {
        jest.useFakeTimers();
        const root = new TransformNode('rootNode', scene);

        // Kick off genuine async I/O that marks the scene as loading until done.
        const pendingAsset = {};
        scene.addPendingData(pendingAsset);
        void readFile(__filename, 'utf8').finally(() => {
            scene.removePendingData(pendingAsset);
        });

        scene.useConstantAnimationDeltaTime = true;
        startPlacementAnimation(scene, root);

        const isAnimating = () => scene.getAnimatableByTarget(root) !== null;

        await waitForRealTime(
            () => {
                // Step fixed 16ms frames only once pending loads have cleared;
                // each failed retry yields a real macrotask so I/O completes.
                for (
                    let frame = 0;
                    frame < 120 && isAnimating() && !scene.isLoading;
                    frame += 1
                ) {
                    scene.render();
                }
                scene.render();

                // Assert a boolean, never `expect(animatable).toBeNull()`:
                // printing a circular Animatable crashes Jest on failure.
                expect(isAnimating()).toBe(false);
                expect(root.rotationQuaternion).toEqualQuaternion(
                    TARGET_ROTATION,
                    1e-4
                );
            },
            { timeout: 5000 }
        );
    });
});
