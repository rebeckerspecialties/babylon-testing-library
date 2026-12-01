/**
 * Example: testing WebXR controller lifecycle, ghost-source filtering, and
 * immersive session re-entry headlessly.
 *
 * Device bugs this pattern catches before putting on a headset:
 * 1. Add-only controller tracking: forgetting `onControllerRemovedObservable`
 *    leaves input modality latched after a controller is set down or a hand
 *    loses tracking.
 * 2. Late async `onMotionControllerInitObservable` firing after the input
 *    source already left: removing a source must cancel its pending init
 *    observer so a departed/disposed controller is never bound.
 * 3. Malformed empty-profile ghost sources (e.g. Snap Spectacles emitting
 *    `profiles: []`) must be ignored consistently on add and remove.
 * 4. Session re-entry: a new `XRSession` starts with
 *    `visibilityState === 'visible'` WITHOUT firing a `visibilitychange`
 *    event. State must be applied from the live session on init, not only on
 *    an event edge.
 */
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { WebXRAbstractMotionController } from '@babylonjs/core/XR/motionController/webXRAbstractMotionController';
import type { WebXRDefaultExperience } from '@babylonjs/core/XR/webXRDefaultExperience';
import type { WebXRInputSource } from '@babylonjs/core/XR/webXRInputSource';
import { WebXRState } from '@babylonjs/core/XR/webXRTypes';
import {
    createMockXrController,
    createMockXrExperience,
    createMockXrInputSource,
    createMockXRSession,
} from '../index';

interface InputTracker {
    activeSources(): ReadonlyMap<XRHandedness, WebXRInputSource>;
    activeControllers(): ReadonlyMap<
        XRHandedness,
        WebXRAbstractMotionController
    >;
    isContentVisible(): boolean;
    dispose(): void;
}

const isUsableSource = (source: WebXRInputSource): boolean =>
    Array.isArray(source.inputSource?.profiles) &&
    source.inputSource.profiles.length > 0;

/** Minimal app-side XR input + session-visibility tracker. */
function attachXrTracker(experience: WebXRDefaultExperience): InputTracker {
    const sources = new Map<XRHandedness, WebXRInputSource>();
    const controllers = new Map<XRHandedness, WebXRAbstractMotionController>();
    const pendingInits = new Map<
        WebXRInputSource,
        Observer<WebXRAbstractMotionController>
    >();
    let visible = false;
    let currentSession: XRSession | undefined;
    let onVisibilityChange: (() => void) | undefined;

    const detachSessionListener = () => {
        if (currentSession && onVisibilityChange) {
            currentSession.removeEventListener(
                'visibilitychange',
                onVisibilityChange
            );
        }
        currentSession = undefined;
        onVisibilityChange = undefined;
    };

    const addObs = experience.input.onControllerAddedObservable.add(
        (source) => {
            if (!isUsableSource(source)) {
                return;
            }
            const handedness = source.inputSource.handedness;
            sources.set(handedness, source);
            const initObs = source.onMotionControllerInitObservable.add(
                (motionController) => {
                    pendingInits.delete(source);
                    if (sources.get(handedness) === source) {
                        controllers.set(handedness, motionController);
                    }
                }
            );
            if (initObs) {
                pendingInits.set(source, initObs);
            }
        }
    );

    const removeObs = experience.input.onControllerRemovedObservable.add(
        (source) => {
            // Unconditionally cancel any pending init for the departing source.
            const pending = pendingInits.get(source);
            if (pending) {
                source.onMotionControllerInitObservable.remove(pending);
                pendingInits.delete(source);
            }
            if (!isUsableSource(source)) {
                return;
            }
            const handedness = source.inputSource.handedness;
            // Reference-equality guard: a stale removal never clobbers a newer source.
            if (sources.get(handedness) === source) {
                sources.delete(handedness);
                controllers.delete(handedness);
            }
        }
    );

    const sessionInitObs =
        experience.baseExperience.sessionManager.onXRSessionInit.add(
            (session) => {
                detachSessionListener();
                currentSession = session;
                // Apply state from the live session immediately (a new session
                // starts 'visible' without firing a visibilitychange event).
                visible = session.visibilityState === 'visible';
                onVisibilityChange = () => {
                    visible = session.visibilityState === 'visible';
                };
                session.addEventListener(
                    'visibilitychange',
                    onVisibilityChange
                );
            }
        );

    const sessionEndObs =
        experience.baseExperience.sessionManager.onXRSessionEnded.add(() => {
            detachSessionListener();
            visible = false;
        });

    return {
        activeSources: () => sources,
        activeControllers: () => controllers,
        isContentVisible: () => visible,
        dispose: () => {
            detachSessionListener();
            experience.input.onControllerAddedObservable.remove(addObs);
            experience.input.onControllerRemovedObservable.remove(removeObs);
            experience.baseExperience.sessionManager.onXRSessionInit.remove(
                sessionInitObs
            );
            experience.baseExperience.sessionManager.onXRSessionEnded.remove(
                sessionEndObs
            );
            for (const [src, obs] of pendingInits) {
                src.onMotionControllerInitObservable.remove(obs);
            }
            pendingInits.clear();
        },
    };
}

describe('example: WebXR controller lifecycle, ghost filtering, and session re-entry', () => {
    it('tracks controller add/remove, cancels stale pending init, and ignores empty-profile ghosts', () => {
        const experience = createMockXrExperience({
            state: WebXRState.IN_XR,
        });
        const tracker = attachXrTracker(experience);

        // 1. Ghost input source (empty profiles) is ignored.
        const ghost = createMockXrInputSource({
            handedness: 'right',
            profiles: [],
        });
        experience.input.onControllerAddedObservable.notifyObservers(ghost);
        expect(tracker.activeSources().size).toBe(0);

        // 2. Real controller added, then removed BEFORE motion-controller init resolves:
        //    a late init notification must NOT bind the departed controller.
        const departing = createMockXrInputSource({
            handedness: 'right',
            uniqueId: 'right-1',
        });
        const { mockController: staleController } = createMockXrController();
        experience.input.onControllerAddedObservable.notifyObservers(departing);
        expect(tracker.activeSources().get('right')).toBe(departing);

        experience.input.onControllerRemovedObservable.notifyObservers(
            departing
        );
        expect(tracker.activeSources().size).toBe(0);

        departing.onMotionControllerInitObservable.notifyObservers(
            staleController
        );
        expect(tracker.activeControllers().size).toBe(0);

        // 3. Replacement controller survives a duplicate stale removal of the old source.
        const replacement = createMockXrInputSource({
            handedness: 'right',
            uniqueId: 'right-2',
        });
        const { mockController: liveController } = createMockXrController();
        experience.input.onControllerAddedObservable.notifyObservers(
            replacement
        );
        replacement.onMotionControllerInitObservable.notifyObservers(
            liveController
        );
        experience.input.onControllerRemovedObservable.notifyObservers(
            departing
        );

        expect(tracker.activeSources().get('right')).toBe(replacement);
        expect(tracker.activeControllers().get('right')).toBe(liveController);

        tracker.dispose();
    });

    it('restores visibility on immersive session re-entry without waiting for a visibilitychange edge', () => {
        const experience = createMockXrExperience();
        const tracker = attachXrTracker(experience);

        // Session 1 starts visible, then transitions hidden and ends.
        const session1Listeners: Record<string, () => void> = {};
        const session1 = createMockXRSession(session1Listeners, {
            visibilityState: 'visible',
        });
        experience.baseExperience.sessionManager.onXRSessionInit.notifyObservers(
            session1
        );
        expect(tracker.isContentVisible()).toBe(true);

        (
            session1 as unknown as { visibilityState: XRVisibilityState }
        ).visibilityState = 'hidden';
        session1Listeners['visibilitychange']();
        expect(tracker.isContentVisible()).toBe(false);

        experience.baseExperience.sessionManager.onXRSessionEnded.notifyObservers(
            undefined as never
        );
        expect(tracker.isContentVisible()).toBe(false);

        // Session 2 begins 'visible' with NO visibilitychange event fired.
        const session2Listeners: Record<string, () => void> = {};
        const session2 = createMockXRSession(session2Listeners, {
            visibilityState: 'visible',
        });
        experience.baseExperience.sessionManager.onXRSessionInit.notifyObservers(
            session2
        );
        expect(tracker.isContentVisible()).toBe(true);

        tracker.dispose();
    });
});
