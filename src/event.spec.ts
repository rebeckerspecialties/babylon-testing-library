import '@babylonjs/core/Materials/standardMaterial';
import { Vector2 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import { Button } from '@babylonjs/gui/2D/controls/button';
import type { Control } from '@babylonjs/gui/2D/controls/control';
import { Grid } from '@babylonjs/gui/2D/controls/grid';
import { createTestScene } from './createTestScene';
import { Event, createEvent, fireEvent } from './event';
import { EventMap, eventMap } from './eventMap';

describe('event', () => {
    let scene: Scene,
        dispose: () => void,
        texture: AdvancedDynamicTexture,
        containerControl: Grid,
        expectedControl: Control,
        uiPlane: Mesh;

    beforeEach(() => {
        ({ scene, dispose } = createTestScene());

        uiPlane = MeshBuilder.CreatePlane('container', {}, scene);
        texture = AdvancedDynamicTexture.CreateForMesh(uiPlane);

        containerControl = new Grid('container');
        containerControl.addColumnDefinition(1);
        containerControl.addColumnDefinition(1);
        texture.addControl(containerControl);

        expectedControl = new Button('button');
        containerControl.addControl(expectedControl, 0, 0);
    });

    afterEach(() => {
        dispose();
    });

    it.each(Object.keys(eventMap))(
        'should create a default event for %s',
        (key: keyof EventMap) => {
            const eventFunc = createEvent[key];
            expect(eventFunc).toBeDefined();

            const event = eventMap[key];
            expect(eventFunc(expectedControl)).toEqual({
                key,
                observableName: event.observableName,
                eventData: event.defaultInit,
            });
        }
    );

    it.each(Object.keys(eventMap))(
        'should fire the %s event',
        (key: keyof EventMap) => {
            const spy = jest.fn();
            const { observableName } = eventMap[key];

            expectedControl[observableName].add(spy as null);

            const fireFunc = fireEvent[key];
            expect(fireFunc).toBeDefined();

            fireFunc(expectedControl);

            expect(spy).toHaveBeenCalledTimes(1);
        }
    );

    it('fires pointerMove on onPointerMoveObservable (regression: was wired to pointer up)', () => {
        const moveSpy = jest.fn();
        const upSpy = jest.fn();
        expectedControl.onPointerMoveObservable.add(moveSpy as null);
        expectedControl.onPointerUpObservable.add(upSpy as null);

        fireEvent.pointerMove(expectedControl);

        expect(moveSpy).toHaveBeenCalledTimes(1);
        expect(upSpy).not.toHaveBeenCalled();
    });

    it('should throw when fireEvent is called with a bad observable name', () => {
        expect(() => {
            fireEvent(expectedControl, {
                key: 'bogusEvent',
                observableName: 'notAnObservable',
                eventData: {},
            } as unknown as Event<'pointerClick'>);
        }).toThrow(
            new Error(
                `Unable to fire an event - event of type "bogusEvent" does not exist on "${expectedControl.getClassName()}"`
            )
        );
    });

    it('should allow passing custom data to fireEvent', () => {
        const spy = jest.fn();
        expectedControl.onWheelObservable.add((eventData) => {
            spy(eventData);
        });

        fireEvent.wheel(expectedControl, new Vector2(0.5, 0.5));

        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(new Vector2(0.5, 0.5));
    });

    it('should allow passing custom data to createEvent', () => {
        const event = createEvent.wheel(expectedControl, new Vector2(0.5, 0.5));

        expect(event).toEqual({
            key: 'wheel',
            observableName: 'onWheelObservable',
            eventData: new Vector2(0.5, 0.5),
        });
    });
});
