import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { createTestScene } from './createTestScene';
import { drainScene } from './drainScene';

function createCountingScene() {
    const testScene = createTestScene();
    new FreeCamera('cam', new Vector3(0, 0, -5), testScene.scene);
    let count = 0;
    testScene.scene.onAfterRenderObservable.add(() => {
        count += 1;
    });
    return { ...testScene, frames: () => count };
}

describe('drainScene', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('renders exactly 60 frames by default', async () => {
        const { scene, dispose, frames } = createCountingScene();
        try {
            await drainScene(scene);
            expect(frames()).toBe(60);
        } finally {
            dispose();
        }
    });

    it('renders the requested maxFrames count', async () => {
        const { scene, dispose, frames } = createCountingScene();
        try {
            await drainScene(scene, { maxFrames: 7 });
            expect(frames()).toBe(7);
        } finally {
            dispose();
        }
    });

    it('renders zero frames when maxFrames is 0', async () => {
        const { scene, dispose, frames } = createCountingScene();
        try {
            await drainScene(scene, { maxFrames: 0 });
            expect(frames()).toBe(0);
        } finally {
            dispose();
        }
    });

    it('awaits a microtask between consecutive frames', async () => {
        const { scene, dispose } = createCountingScene();
        const events: string[] = [];
        let n = 0;
        scene.onAfterRenderObservable.add(() => {
            const frame = ++n;
            events.push(`render:${frame}`);
            void Promise.resolve().then(() => {
                events.push(`microtask:${frame}`);
            });
        });

        try {
            await drainScene(scene, { maxFrames: 3 });
            expect(events).toEqual([
                'render:1',
                'microtask:1',
                'render:2',
                'microtask:2',
                'render:3',
                'microtask:3',
            ]);
        } finally {
            dispose();
        }
    });

    describe('under fake timers', () => {
        it('does not advance fake timers or run pending timer callbacks', async () => {
            jest.useFakeTimers();
            const { scene, dispose, frames } = createCountingScene();
            const startNow = Date.now();
            const zeroTimer = jest.fn();
            const laterTimer = jest.fn();
            setTimeout(zeroTimer, 0);
            setTimeout(laterTimer, 100);

            try {
                await drainScene(scene, { maxFrames: 10 });

                expect(frames()).toBe(10);
                expect(Date.now()).toBe(startNow);
                expect(zeroTimer).not.toHaveBeenCalled();
                expect(laterTimer).not.toHaveBeenCalled();

                // Timers only run when the test explicitly advances them.
                jest.advanceTimersByTime(100);
                expect(zeroTimer).toHaveBeenCalledTimes(1);
                expect(laterTimer).toHaveBeenCalledTimes(1);
            } finally {
                dispose();
            }
        });
    });

    describe('error handling', () => {
        it('rethrows ordinary render errors', async () => {
            const { scene, dispose } = createCountingScene();
            scene.onAfterRenderObservable.add(() => {
                throw new Error('render boom');
            });

            try {
                await expect(
                    drainScene(scene, { maxFrames: 3 })
                ).rejects.toThrow('render boom');
            } finally {
                dispose();
            }
        });

        it('swallows WebGL context lost errors and completes all frames', async () => {
            const { scene, dispose, frames } = createCountingScene();
            scene.onAfterRenderObservable.add(() => {
                throw new Error('WebGL context lost');
            });

            try {
                await drainScene(scene, { maxFrames: 4 });
                expect(frames()).toBe(4);
            } finally {
                dispose();
            }
        });

        it('swallows errors when a real Babylon Scene is already disposed', async () => {
            const { scene, dispose } = createCountingScene();
            scene.dispose();
            jest.spyOn(scene, 'render').mockImplementation(() => {
                throw new Error('render after real dispose');
            });

            try {
                await expect(
                    drainScene(scene, { maxFrames: 2 })
                ).resolves.toBeUndefined();
            } finally {
                dispose();
            }
        });

        it('swallows errors when a mock scene exposes isDisposed() => true', async () => {
            const scene = {
                render: jest.fn(() => {
                    throw new Error('render after dispose');
                }),
                isDisposed: () => true,
            } as unknown as Scene;

            await expect(
                drainScene(scene, { maxFrames: 2 })
            ).resolves.toBeUndefined();
            expect(scene.render).toHaveBeenCalledTimes(2);
        });

        it('swallows errors once the engine is disposed', async () => {
            const scene = {
                render: jest.fn(() => {
                    throw new Error('render after engine dispose');
                }),
                isDisposed: false,
                getEngine: () => ({ _isDisposed: true }),
            } as unknown as Scene;

            await expect(
                drainScene(scene, { maxFrames: 2 })
            ).resolves.toBeUndefined();
        });
    });
});
