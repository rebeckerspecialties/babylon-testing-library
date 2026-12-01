import type { Scene } from '@babylonjs/core/scene';
import type { Nullable } from '@babylonjs/core/types';
import type { Control } from '@babylonjs/gui/2D/controls/control';
import type { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';

export interface ControlVisibilityOptions {
    /**
     * Minimum required `hostMesh.visibility` for mesh-hosted GUI textures.
     * When omitted, any `visibility > 0` passes. Pass `1` when asserting a
     * fade-in animation has reached full opacity.
     */
    minVisibility?: number;
}

export interface ControlVisibilityResult {
    visible: boolean;
    /** Diagnostic explaining why the control is not visible to the user. */
    reason?: string;
}

type FullscreenHostLike = AdvancedDynamicTexture & {
    _isFullscreen?: boolean;
    layer?: { isEnabled?: boolean } | null;
};

const describeControl = (control: Control): string =>
    control.name ? `"${control.name}"` : control.getClassName();

/**
 * Checks whether a Babylon GUI control is actually visible to the user in
 * `scene`, closing the visibility-blindness of `*ByText` / `*ByName` queries.
 *
 * Verifies:
 * - Every GUI ancestor from `control` up to the root has `isVisible === true`,
 *   `notRenderable` falsy, and `alpha > 0`.
 * - `control.host` exists and is still attached to `scene.textures`.
 * - For fullscreen UIs (`CreateFullscreenUI`), the backing layer is enabled.
 * - For mesh-hosted UIs (`CreateForMesh`), a host mesh exists in
 *   `scene.meshes` whose material uses `control.host`, and that mesh is not
 *   disposed, has `isVisible === true`, `isEnabled() === true` (including
 *   every ancestor `TransformNode`), sufficient `visibility`, and
 *   `material.alpha > 0`.
 */
export function checkControlVisibility(
    control: Control,
    scene: Scene,
    options: ControlVisibilityOptions = {}
): ControlVisibilityResult {
    const { minVisibility } = options;

    for (
        let ancestor: Nullable<Control> = control;
        ancestor;
        ancestor = ancestor.parent
    ) {
        const label =
            ancestor === control
                ? `control ${describeControl(ancestor)}`
                : `ancestor ${describeControl(ancestor)}`;
        if (!ancestor.isVisible) {
            return { visible: false, reason: `${label} has isVisible = false` };
        }
        if (ancestor.notRenderable) {
            return {
                visible: false,
                reason: `${label} has notRenderable = true`,
            };
        }
        if (!(ancestor.alpha > 0)) {
            return {
                visible: false,
                reason: `${label} has alpha = ${ancestor.alpha}`,
            };
        }
    }

    const host = control.host as FullscreenHostLike | undefined;
    if (!host) {
        return {
            visible: false,
            reason: `control ${describeControl(control)} has no host AdvancedDynamicTexture`,
        };
    }

    if (!scene.textures.includes(host)) {
        return {
            visible: false,
            reason: `host texture "${host.name}" is not attached to the scene`,
        };
    }

    if (host._isFullscreen || host.layer) {
        if (host.layer && host.layer.isEnabled === false) {
            return {
                visible: false,
                reason: `fullscreen UI layer for "${host.name}" is disabled`,
            };
        }
        return { visible: true };
    }

    const hostMesh = scene.meshes.find((mesh) =>
        mesh.material?.getActiveTextures().includes(host)
    );
    if (!hostMesh) {
        return {
            visible: false,
            reason: `no mesh in scene hosts texture "${host.name}"`,
        };
    }
    if (hostMesh.isDisposed()) {
        return {
            visible: false,
            reason: `host mesh "${hostMesh.name}" is disposed`,
        };
    }
    if (!hostMesh.isVisible) {
        return {
            visible: false,
            reason: `host mesh "${hostMesh.name}" has isVisible = false`,
        };
    }
    if (!hostMesh.isEnabled()) {
        return {
            visible: false,
            reason: `host mesh "${hostMesh.name}" is disabled (isEnabled() === false)`,
        };
    }
    if (
        minVisibility !== undefined
            ? !(hostMesh.visibility >= minVisibility)
            : !(hostMesh.visibility > 0)
    ) {
        const requirement =
            minVisibility !== undefined ? `>= ${minVisibility}` : '> 0';
        return {
            visible: false,
            reason: `host mesh "${hostMesh.name}" has visibility = ${hostMesh.visibility} (expected ${requirement})`,
        };
    }
    const materialAlpha = hostMesh.material?.alpha ?? 1;
    if (!(materialAlpha > 0)) {
        return {
            visible: false,
            reason: `host mesh "${hostMesh.name}" material has alpha = ${materialAlpha}`,
        };
    }

    return { visible: true };
}

/**
 * Boolean shorthand for {@link checkControlVisibility}.
 */
export function isControlVisible(
    control: Control,
    scene: Scene,
    options?: ControlVisibilityOptions
): boolean {
    return checkControlVisibility(control, scene, options).visible;
}
