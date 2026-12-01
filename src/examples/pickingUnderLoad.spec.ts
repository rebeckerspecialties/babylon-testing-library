/**
 * Example: ray-picking moving meshes and rotated thin instances across async
 * loads under fake timers.
 *
 * Lessons encoded from CI flakes:
 * 1. Precomputing a ray target once before retrying fails when a mesh or thin
 *    instance moves asynchronously or world matrices settle on a later render
 *    pass — `getPickInfo` renders and recomputes the target inside every retry.
 * 2. Supplying a loose predicate like `(m) => m.name === 'btn'` silently
 *    bypasses Babylon's default `isPickable`/`isEnabled`/`isVisible` checks
 *    and lets tests click disabled buttons. `getPickInfo`'s default filter
 *    honors all three.
 * 3. `pickThinInstance` transforms local instance positions through the host
 *    mesh's full world matrix (handling rotation/parenting) and should be
 *    called inside `waitForRealTime` when buffers populate asynchronously.
 * 4. Under `jest.useFakeTimers()`, real async work (file/HTTP loads) completes
 *    without starving I/O or spinning thousands of fake-clock ticks.
 */
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { readFile } from 'fs/promises';
import {
    clickMesh,
    createTestScene,
    pickThinInstance,
    waitForRealTime,
} from '../index';

describe('example: ray-picking meshes and thin instances across async loads', () => {
    let scene: Scene;
    let dispose: () => void;
    let camera: FreeCamera;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());
        camera = new FreeCamera('camera', new Vector3(0, 0, -8), scene);
    });

    afterEach(() => {
        jest.useRealTimers();
        dispose();
    });

    it('recomputes the pick target as a mesh becomes enabled and moves asynchronously under fake timers', async () => {
        jest.useFakeTimers();

        const menuRoot = new TransformNode('menuRoot', scene);
        menuRoot.setEnabled(false); // Disabled until async setup finishes.

        const playButton = MeshBuilder.CreateBox('playBtn', { size: 1 }, scene);
        playButton.parent = menuRoot;
        playButton.position.set(10, 0, 0);

        let clicks = 0;
        scene.onPointerObservable.add((info) => {
            if (
                info.type === PointerEventTypes.POINTERUP &&
                info.pickInfo?.pickedMesh === playButton
            ) {
                clicks += 1;
            }
        });

        // Simulate async asset/data readiness enabling & positioning the button.
        void readFile(__filename, 'utf8').then(() => {
            playButton.position.set(-2, 1, 0);
            menuRoot.setEnabled(true);
        });

        // clickMesh retries in real elapsed time, skipping the disabled state
        // and recomputing the ray target after the button moves.
        const pick = await clickMesh(scene, playButton, { timeout: 5000 });

        expect(pick.pickedMesh).toBe(playButton);
        expect(clicks).toBe(1);
    });

    it('picks a thin instance on a rotated, parented mesh once its buffer arrives asynchronously', async () => {
        jest.useFakeTimers();

        const carouselRoot = new TransformNode('carouselRoot', scene);
        carouselRoot.rotationQuaternion = Quaternion.RotationAxis(
            Vector3.Forward(),
            Math.PI / 2
        );

        const cubes = MeshBuilder.CreateBox('itemCubes', { size: 0.8 }, scene);
        cubes.parent = carouselRoot;
        cubes.thinInstanceEnablePicking = true;

        // Populate thin instances asynchronously via real I/O (not available on frame 0).
        void readFile(__filename, 'utf8').then(() => {
            const matrices = new Float32Array(32);
            Matrix.Translation(0, 0, 0).copyToArray(matrices, 0);
            Matrix.Translation(2.5, 0, 0).copyToArray(matrices, 16);
            cubes.thinInstanceSetBuffer('matrix', matrices, 16);
        });

        const pickInfo = await waitForRealTime(
            () => {
                scene.render();
                const info = pickThinInstance(scene, cubes, 1, {
                    origin: camera.position,
                });
                if (
                    info?.pickedMesh !== cubes ||
                    info.thinInstanceIndex !== 1
                ) {
                    throw new Error('thin instance 1 not pickable yet');
                }
                return info;
            },
            { timeout: 5000 }
        );

        expect(pickInfo.pickedMesh).toBe(cubes);
        expect(pickInfo.thinInstanceIndex).toBe(1);
    });
});
