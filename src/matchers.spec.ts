import '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import { createTestScene } from './createTestScene';
import { babylonMatchers, setupBabylonExpect } from './matchers';

setupBabylonExpect();

describe('babylon matchers', () => {
    it('registers all six matchers', () => {
        expect(Object.keys(babylonMatchers).sort()).toEqual([
            'toBeVisibleInScene',
            'toEqualColor3',
            'toEqualColor4',
            'toEqualMatrix',
            'toEqualQuaternion',
            'toEqualVector3',
        ]);
    });

    it('toEqualVector3 passes for equal vectors', () => {
        expect(new Vector3(1, 2, 3)).toEqualVector3(new Vector3(1, 2, 3));
    });

    it('toEqualVector3 fails for different vectors with a readable message', () => {
        expect(() =>
            expect(new Vector3(1, 2, 3)).toEqualVector3(new Vector3(4, 5, 6))
        ).toThrow(/Expected:.*4.*5.*6/s);
    });

    it('supports negated failure messages via .not', () => {
        expect(() =>
            expect(new Vector3(1, 2, 3)).not.toEqualVector3(
                new Vector3(1, 2, 3)
            )
        ).toThrow(/Expected Vector3 not to equal/s);
    });

    it('toEqualVector3 supports epsilon comparison', () => {
        expect(new Vector3(1.0001, 2, 3)).toEqualVector3(
            new Vector3(1, 2, 3),
            0.01
        );
        expect(() =>
            expect(new Vector3(1.0001, 2, 3)).toEqualVector3(
                new Vector3(1, 2, 3),
                0.00001
            )
        ).toThrow();
    });

    it('rejects values of the wrong type', () => {
        expect(() =>
            expect('not a vector').toEqualVector3(new Vector3(1, 2, 3))
        ).toThrow('Expected received value to be a Vector3');
        expect(() =>
            expect(new Vector3(1, 2, 3)).toEqualVector3(
                'not a vector' as unknown as Vector3
            )
        ).toThrow('Expected expected value to be a Vector3');
    });

    it('toEqualQuaternion compares quaternions', () => {
        expect(Quaternion.Identity()).toEqualQuaternion(Quaternion.Identity());
    });

    it('toEqualMatrix compares matrices', () => {
        expect(Matrix.Identity()).toEqualMatrix(Matrix.Identity());
        expect(() =>
            expect(Matrix.Identity()).toEqualMatrix(Matrix.Zero())
        ).toThrow();
    });

    it('toEqualColor3 and toEqualColor4 compare colors', () => {
        expect(new Color3(0.5, 0.5, 0.5)).toEqualColor3(
            new Color3(0.5, 0.5, 0.5)
        );
        expect(new Color4(0.1, 0.2, 0.3, 1)).toEqualColor4(
            new Color4(0.1, 0.2, 0.3, 1)
        );
    });

    it('toBeVisibleInScene checks control and host visibility with clear diagnostics', () => {
        const { scene, dispose } = createTestScene();
        try {
            const plane = MeshBuilder.CreatePlane('panel', {}, scene);
            const texture = AdvancedDynamicTexture.CreateForMesh(plane, 64, 64);
            const label = new TextBlock('greeting', 'Hello');
            texture.addControl(label);

            expect(label).toBeVisibleInScene(scene);

            plane.visibility = 0;
            expect(() => expect(label).toBeVisibleInScene(scene)).toThrow(
                /visibility = 0/
            );
            expect(label).not.toBeVisibleInScene(scene);

            expect(() =>
                expect('not a control').toBeVisibleInScene(scene)
            ).toThrow('Expected received value to be a Control');
        } finally {
            dispose();
        }
    });
});
