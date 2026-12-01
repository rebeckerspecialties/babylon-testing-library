import { EngineStore } from '@babylonjs/core/Engines/engineStore';
import { createTestScene } from './createTestScene';

describe('createTestScene', () => {
    it('creates a NullEngine and attached Scene and cleans up EngineStore.Instances on dispose', () => {
        const beforeCount = EngineStore.Instances.length;
        const { engine, scene, dispose } = createTestScene();

        expect(scene.getEngine()).toBe(engine);
        expect(EngineStore.Instances).toContain(engine);
        expect(scene.isDisposed).toBe(false);

        dispose();

        expect(scene.isDisposed).toBe(true);
        expect(EngineStore.Instances.length).toBe(beforeCount);
    });

    it('is idempotent when dispose is called multiple times', () => {
        const { dispose } = createTestScene();

        expect(() => {
            dispose();
            dispose();
        }).not.toThrow();
    });

    it('still disposes the engine if scene.dispose() throws', () => {
        const beforeCount = EngineStore.Instances.length;
        const { engine, scene, dispose } = createTestScene();
        const engineDisposeSpy = jest.spyOn(engine, 'dispose');
        jest.spyOn(scene, 'dispose').mockImplementation(() => {
            throw new Error('scene teardown failed');
        });

        expect(() => dispose()).toThrow('scene teardown failed');
        expect(engineDisposeSpy).toHaveBeenCalledTimes(1);
        expect(EngineStore.Instances.length).toBe(beforeCount);
    });

    it('handles a scene already disposed before dispose() is called', () => {
        const beforeCount = EngineStore.Instances.length;
        const { scene, dispose } = createTestScene();

        scene.dispose();
        expect(() => dispose()).not.toThrow();
        expect(EngineStore.Instances.length).toBe(beforeCount);
    });

    it('forwards SceneOptions and NullEngineOptions', () => {
        const { engine, scene, dispose } = createTestScene(
            { useClonedMeshMap: true },
            { renderWidth: 640, renderHeight: 480 }
        );
        try {
            expect(engine.getRenderWidth()).toBe(640);
            expect(engine.getRenderHeight()).toBe(480);
            expect(scene.isDisposed).toBe(false);
        } finally {
            dispose();
        }
    });
});
