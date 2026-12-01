import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import {
    PointerEventTypes,
    type PointerInfo,
} from '@babylonjs/core/Events/pointerEvents';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { createTestScene } from './createTestScene';
import {
    clickMesh,
    fireMeshPointer,
    getPickInfo,
    hoverMesh,
    pickThinInstance,
} from './mesh-events';

describe('mesh events', () => {
    let scene: Scene;
    let dispose: () => void;
    let button: Mesh;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());
        new FreeCamera('camera', new Vector3(0, 0, -5), scene);
        button = MeshBuilder.CreateBox('button', { size: 1 }, scene);
    });

    afterEach(() => {
        dispose();
    });

    it('clickMesh fires pointer down then pointer up with a real pick of the mesh', async () => {
        const received: PointerInfo[] = [];
        scene.onPointerObservable.add((pointerInfo) => {
            received.push(pointerInfo);
        });

        const pickInfo = await clickMesh(scene, button);

        expect(received.map((info) => info.type)).toEqual([
            PointerEventTypes.POINTERDOWN,
            PointerEventTypes.POINTERUP,
        ]);
        expect(pickInfo.pickedMesh).toEqual(button);
        expect(received[0].pickInfo?.pickedMesh).toEqual(button);
    });

    it('fireMeshPointer can fire a single pointer up (no down)', async () => {
        const received: PointerInfo[] = [];
        scene.onPointerObservable.add((pointerInfo) => {
            received.push(pointerInfo);
        });

        await fireMeshPointer(scene, button, PointerEventTypes.POINTERUP);

        expect(received.map((info) => info.type)).toEqual([
            PointerEventTypes.POINTERUP,
        ]);
    });

    it('hoverMesh fires a pointer move over the mesh', async () => {
        const received: PointerInfo[] = [];
        scene.onPointerObservable.add((pointerInfo) => {
            received.push(pointerInfo);
        });

        await hoverMesh(scene, button);

        expect(received.map((info) => info.type)).toEqual([
            PointerEventTypes.POINTERMOVE,
        ]);
    });

    it('tags the synthesized event with the requested pointerType', async () => {
        const received: PointerInfo[] = [];
        scene.onPointerObservable.add((pointerInfo) => {
            received.push(pointerInfo);
        });

        await fireMeshPointer(scene, button, PointerEventTypes.POINTERUP, {
            pointerType: 'xr-near',
        });

        const event = received[0].event as unknown as {
            pointerType?: string;
        };
        expect(event.pointerType).toEqual('xr-near');
    });

    it('accepts an explicit ray origin', async () => {
        const pickInfo = await getPickInfo(scene, button, {
            origin: new Vector3(0, 0, 3),
        });
        expect(pickInfo.pickedMesh).toEqual(button);
    });

    it('re-renders and recomputes the pick target on every retry', async () => {
        button.position.set(2, 1, 0);

        const pickInfo = await getPickInfo(scene, button);
        expect(pickInfo.pickedMesh).toEqual(button);
    });

    it('rejects with the pick failure when the mesh is unpickable, invisible, or disabled via ancestor', async () => {
        button.isPickable = false;
        await expect(
            getPickInfo(scene, button, { timeout: 80, interval: 20 })
        ).rejects.toThrow('Expected to pick button, but picked: nothing');
        button.isPickable = true;

        button.isVisible = false;
        await expect(
            getPickInfo(scene, button, { timeout: 80, interval: 20 })
        ).rejects.toThrow('Expected to pick button, but picked: nothing');
        button.isVisible = true;

        const parent = new TransformNode('gate', scene);
        button.parent = parent;
        parent.setEnabled(false);
        await expect(
            getPickInfo(scene, button, { timeout: 80, interval: 20 })
        ).rejects.toThrow('Expected to pick button, but picked: nothing');
    });

    it('reports a clear diagnostic when the ray origin equals the mesh position', async () => {
        await expect(
            getPickInfo(scene, button, {
                origin: Vector3.Zero(),
                timeout: 60,
                interval: 20,
            })
        ).rejects.toThrow(/ray origin equals mesh position/);
    });

    it('pickThinInstance picks a specific thin instance', () => {
        // thinInstanceAdd is gated on engine instancedArrays support (absent
        // under NullEngine); thinInstanceSetBuffer is plain data and works.
        button.thinInstanceEnablePicking = true;
        const matrices = new Float32Array(32);
        Matrix.Translation(0, 0, 0).copyToArray(matrices, 0);
        Matrix.Translation(2.5, 0, 0).copyToArray(matrices, 16);
        button.thinInstanceSetBuffer('matrix', matrices, 16);
        scene.render();

        const pickInfo = pickThinInstance(scene, button, 1, {
            origin: new Vector3(2.5, 0, -5),
        });

        expect(pickInfo?.pickedMesh).toEqual(button);
        expect(pickInfo?.thinInstanceIndex).toEqual(1);
    });

    it('pickThinInstance transforms local instance positions through a rotated parented mesh world matrix', () => {
        const root = new TransformNode('rotatedRoot', scene);
        root.position.set(1, 0, 0);
        // 90° around Z maps local (+3, 0, 0) to world (1, +3, 0).
        root.rotationQuaternion = Quaternion.RotationAxis(
            Vector3.Forward(),
            Math.PI / 2
        );
        button.parent = root;
        button.thinInstanceEnablePicking = true;

        const matrices = new Float32Array(32);
        Matrix.Translation(0, 0, 0).copyToArray(matrices, 0);
        Matrix.Translation(3, 0, 0).copyToArray(matrices, 16);
        button.thinInstanceSetBuffer('matrix', matrices, 16);
        scene.render();

        const pickInfo = pickThinInstance(scene, button, 1, {
            origin: new Vector3(1, 3, -5),
        });

        expect(pickInfo?.pickedMesh).toEqual(button);
        expect(pickInfo?.thinInstanceIndex).toEqual(1);
    });

    it('pickThinInstance throws a clear error for an out-of-range index', () => {
        expect(() => pickThinInstance(scene, button, 0)).toThrow(
            'Mesh button has no thin instance at index 0 (found 0)'
        );
    });
});
