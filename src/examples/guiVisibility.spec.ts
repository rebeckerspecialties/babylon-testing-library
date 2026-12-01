/**
 * Example: closing visibility-blind GUI queries (`getByText` / `getByName`).
 *
 * Why inaccurate GUI tests pass on broken UI:
 * - `*ByText` and `*ByName` walk every `AdvancedDynamicTexture` in the scene
 *   regardless of `isVisible`, `notRenderable`, `alpha`, or the host plane's
 *   mesh state (`visibility`, `isVisible`, `isEnabled()`, `material.alpha`).
 * - Calling `fireEvent.pointerUp(button)` also notifies the control's
 *   observable directly even when the modal plane is hidden or faded out.
 *
 * Always pair queries with `expect(control).toBeVisibleInScene(scene)` (or
 * `isControlVisible`) when asserting that UI is genuinely shown to the user.
 */
import '@babylonjs/core/Materials/standardMaterial';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { Button } from '@babylonjs/gui/2D/controls/button';
import { Grid } from '@babylonjs/gui/2D/controls/grid';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import {
    createTestScene,
    fireEvent,
    getByText,
    isControlVisible,
    setupBabylonExpect,
} from '../index';

setupBabylonExpect();

describe('example: verifying Babylon GUI controls are actually shown to the user', () => {
    let scene: Scene;
    let dispose: () => void;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());
    });

    afterEach(() => {
        dispose();
    });

    it('catches hidden, disabled, and faded modals that getByText alone still matches', () => {
        const modalRoot = new TransformNode('dialogRoot', scene);
        const modalPlane = MeshBuilder.CreatePlane('dialogPlane', {}, scene);
        modalPlane.parent = modalRoot;
        modalPlane.visibility = 0; // Modal exists in the scene graph, but faded out!

        const adt = AdvancedDynamicTexture.CreateForMesh(modalPlane, 256, 256);
        const container = new Grid('dialogGrid');
        const heading = new TextBlock('dialogHeading', 'Sign in required');
        const actionBtn = Button.CreateSimpleButton('signInBtn', 'Continue');
        container.addControl(heading);
        container.addControl(actionBtn);
        adt.addControl(container);

        // Pitfall: getByText STILL finds the text while visibility === 0!
        const foundHeading = getByText(scene, 'Sign in required');
        expect(foundHeading).toBe(heading);

        // Visibility-aware check catches that the user cannot see it.
        expect(foundHeading).not.toBeVisibleInScene(scene);

        // Mid-fade: partially visible, but not yet at full opacity (visibility === 1).
        modalPlane.visibility = 0.25;
        expect(foundHeading).toBeVisibleInScene(scene);
        expect(foundHeading).not.toBeVisibleInScene(scene, {
            minVisibility: 1,
        });

        // Fully shown: passes strict opacity check too.
        modalPlane.visibility = 1;
        expect(foundHeading).toBeVisibleInScene(scene, { minVisibility: 1 });
        expect(actionBtn).toBeVisibleInScene(scene, { minVisibility: 1 });

        // Dismissing via parent node disabling OR GUI container hiding is caught.
        modalRoot.setEnabled(false);
        expect(isControlVisible(actionBtn, scene)).toBe(false);
        modalRoot.setEnabled(true);

        container.isVisible = false;
        expect(actionBtn).not.toBeVisibleInScene(scene);
        container.isVisible = true;

        // Safe to interact once proven visible.
        const onContinue = jest.fn();
        actionBtn.onPointerUpObservable.add(onContinue);
        expect(actionBtn).toBeVisibleInScene(scene, { minVisibility: 1 });
        fireEvent.pointerUp(actionBtn);
        expect(onContinue).toHaveBeenCalledTimes(1);
    });
});
