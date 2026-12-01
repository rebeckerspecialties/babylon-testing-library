import '@babylonjs/core/Materials/standardMaterial';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { Button } from '@babylonjs/gui/2D/controls/button';
import { Grid } from '@babylonjs/gui/2D/controls/grid';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import { createTestScene } from './createTestScene';
import { setupBabylonExpect } from './matchers';
import { checkControlVisibility, isControlVisible } from './visibility';

setupBabylonExpect();

describe('control visibility checks', () => {
    let scene: Scene;
    let dispose: () => void;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());
    });

    afterEach(() => {
        dispose();
    });

    const buildMeshHostedControl = () => {
        const root = new TransformNode('modalRoot', scene);
        const plane = MeshBuilder.CreatePlane('modalPlane', {}, scene);
        plane.parent = root;
        const texture = AdvancedDynamicTexture.CreateForMesh(plane, 128, 128);
        const wrapper = new Grid('modalWrapper');
        const button = Button.CreateSimpleButton('confirmBtn', 'Confirm');
        wrapper.addControl(button);
        texture.addControl(wrapper);
        return { root, plane, texture, wrapper, button };
    };

    it('passes when the control, its ancestors, and host mesh are visible and opaque', () => {
        const { button } = buildMeshHostedControl();

        expect(checkControlVisibility(button, scene)).toEqual({
            visible: true,
        });
        expect(isControlVisible(button, scene)).toBe(true);
        expect(button).toBeVisibleInScene(scene);
        expect(button).toBeVisibleInScene(scene, { minVisibility: 1 });
    });

    it('fails with a clear reason when the control or an ancestor is hidden, notRenderable, or transparent', () => {
        const { wrapper, button } = buildMeshHostedControl();

        wrapper.isVisible = false;
        expect(checkControlVisibility(button, scene)).toEqual({
            visible: false,
            reason: 'ancestor "modalWrapper" has isVisible = false',
        });
        expect(button).not.toBeVisibleInScene(scene);
        wrapper.isVisible = true;

        wrapper.notRenderable = true;
        expect(checkControlVisibility(button, scene).reason).toContain(
            'notRenderable = true'
        );
        wrapper.notRenderable = false;

        button.alpha = 0;
        expect(checkControlVisibility(button, scene).reason).toContain(
            'alpha = 0'
        );
    });

    it('fails when the host mesh or its ancestor TransformNode is hidden, disabled, faded, or has transparent material', () => {
        const { root, plane, button } = buildMeshHostedControl();

        plane.isVisible = false;
        expect(checkControlVisibility(button, scene).reason).toContain(
            'host mesh "modalPlane" has isVisible = false'
        );
        plane.isVisible = true;

        root.setEnabled(false);
        expect(checkControlVisibility(button, scene).reason).toContain(
            'host mesh "modalPlane" is disabled'
        );
        root.setEnabled(true);

        plane.visibility = 0;
        expect(checkControlVisibility(button, scene).reason).toContain(
            'visibility = 0'
        );

        plane.visibility = 0.5;
        expect(isControlVisible(button, scene)).toBe(true);
        expect(isControlVisible(button, scene, { minVisibility: 1 })).toBe(
            false
        );
        expect(
            checkControlVisibility(button, scene, { minVisibility: 1 }).reason
        ).toContain('expected >= 1');
        plane.visibility = 1;

        if (plane.material) {
            plane.material.alpha = 0;
            expect(checkControlVisibility(button, scene).reason).toContain(
                'material has alpha = 0'
            );
            plane.material.alpha = 1;
        }

        plane.dispose();
        expect(isControlVisible(button, scene)).toBe(false);
    });

    it('supports fullscreen AdvancedDynamicTexture UIs', () => {
        const hud = AdvancedDynamicTexture.CreateFullscreenUI(
            'hud',
            true,
            scene
        );
        const label = new TextBlock('status', 'Ready');
        hud.addControl(label);

        expect(label).toBeVisibleInScene(scene);

        label.isVisible = false;
        expect(label).not.toBeVisibleInScene(scene);
        label.isVisible = true;

        if (hud.layer) {
            hud.layer.isEnabled = false;
            expect(label).not.toBeVisibleInScene(scene);
        }
    });

    it('fails when a control is detached from any host texture or scene', () => {
        const orphan = new TextBlock('orphan', 'Nowhere');
        expect(checkControlVisibility(orphan, scene).visible).toBe(false);

        const { texture, button } = buildMeshHostedControl();
        texture.dispose();
        expect(checkControlVisibility(button, scene).visible).toBe(false);
    });
});
