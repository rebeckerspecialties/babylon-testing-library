import '@babylonjs/core/Materials/standardMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { AdvancedDynamicTexture } from '@babylonjs/gui/2D/advancedDynamicTexture';
import type { Control } from '@babylonjs/gui/2D/controls/control';
import { Grid } from '@babylonjs/gui/2D/controls/grid';
import { TextBlock } from '@babylonjs/gui/2D/controls/textBlock';
import { createTestScene } from '../createTestScene';
import {
    findAllByText,
    findByText,
    getAllByText,
    getByText,
    queryAllByText,
    queryByText,
} from './text';
import { BabylonContainer } from './utils';
import { getMultipleElementsFoundError } from '../query-helpers';

describe('text query', () => {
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

        expectedControl = new TextBlock('text', 'Hello World!');
        containerControl.addControl(expectedControl, 0, 0);
    });

    afterEach(() => {
        dispose();
    });

    const scenarios: [string, () => BabylonContainer][] = [
        ['a scene', () => scene],
        ['a texture', () => texture],
        ['a control', () => containerControl],
        ['itself', () => expectedControl],
    ];

    const allByFunctions: [
        string,
        (container: BabylonContainer, text: string) => Control[],
    ][] = [
        ['getAllByText', getAllByText],
        ['queryAllByText', queryAllByText],
    ];

    const singleFunctions: [
        string,
        (container: BabylonContainer, text: string) => Control,
    ][] = [
        ['getByText', getByText],
        ['queryByText', queryByText],
    ];

    describe.each(scenarios)('When querying %s', (_label, getContainer) => {
        describe('with a single matching element', () => {
            it.each(allByFunctions)(
                'should %s for a control with matching text',
                (_label, allByText) => {
                    const container = getContainer();
                    const resultControl = allByText(container, 'Hello World!');
                    expect(resultControl).toBeDefined();
                    expect(resultControl).toHaveLength(1);
                    expect(resultControl[0]).toEqual(expectedControl);
                }
            );

            it.each(singleFunctions)(
                'should %s for a control with matching text',
                (_label, singleText) => {
                    const container = getContainer();
                    const resultControl = singleText(container, 'Hello World!');
                    expect(resultControl).toEqual(expectedControl);
                }
            );

            it('should wait for an element with matching text', async () => {
                const container = getContainer();
                const resultControl = await findByText(
                    container,
                    'Hello World!'
                );
                expect(resultControl).toEqual(expectedControl);
            });

            it('should wait for elements with matching text', async () => {
                const container = getContainer();
                const resultControl = await findAllByText(
                    container,
                    'Hello World!'
                );
                expect(resultControl).toEqual([expectedControl]);
            });
        });

        describe('with no matching elements', () => {
            it('should return an empty list when querying non-existent text with queryAllByText', () => {
                const container = getContainer();
                const resultControl = queryAllByText(
                    container,
                    'Not real text'
                );
                expect(resultControl).toEqual([]);
            });

            it('should return null when querying non-existent text with queryByText', () => {
                const container = getContainer();
                const resultControl = queryByText(container, 'Not real text');
                expect(resultControl).toEqual(null);
            });

            it('should error when querying non-existent text with getAllByText', () => {
                const container = getContainer();
                expect(() => getAllByText(container, 'Not real text')).toThrow(
                    new Error(
                        `Failed to find an element matching: Not real text. Container: ${container}`
                    )
                );
            });

            it('should error when querying non-existent text with getByText', () => {
                const container = getContainer();
                expect(() => getByText(container, 'Not real text')).toThrow(
                    new Error(
                        `Failed to find an element matching: Not real text. Container: ${container}`
                    )
                );
            });

            it('should throw with findByText after waiting for the timeout', async () => {
                const container = getContainer();
                await expect(
                    findByText(container, 'Not real text', { timeout: 10 })
                ).rejects.toEqual(
                    new Error(
                        `Failed to find an element matching: Not real text. Container: ${container}`
                    )
                );
            });

            it('should throw with findAllByText after waiting for the timeout', async () => {
                const container = getContainer();
                await expect(
                    findAllByText(container, 'Not real text', { timeout: 10 })
                ).rejects.toEqual(
                    new Error(
                        `Failed to find an element matching: Not real text. Container: ${container}`
                    )
                );
            });
        });

        describe('with multiple matching elements', () => {
            let duplicateControl: Control;

            beforeEach(() => {
                containerControl.setRowDefinition(0, 0.5);
                containerControl.addColumnDefinition(0.5);

                duplicateControl = new TextBlock('text', 'Hello World!');
                containerControl.addControl(duplicateControl, 0, 1);
            });

            it.each(allByFunctions)(
                'should return multiple controls when querying with %s',
                (_label, allByText) => {
                    const container = getContainer();
                    if (container === expectedControl) {
                        return;
                    }

                    const resultControl = allByText(container, 'Hello World!');
                    expect(resultControl).toHaveLength(2);
                    expect(resultControl).toEqual([
                        expectedControl,
                        duplicateControl,
                    ]);
                }
            );

            it.each(allByFunctions)(
                'should return a single control',
                (_label, allByText) => {
                    if (getContainer() !== expectedControl) {
                        return;
                    }

                    const resultControl = allByText(
                        expectedControl,
                        'Hello World!'
                    );
                    expect(resultControl).toHaveLength(1);
                    expect(resultControl).toEqual([expectedControl]);
                }
            );

            it.each(singleFunctions)(
                'should error when finding multiple controls with %s',
                (_label, singleText) => {
                    const container = getContainer();
                    if (container === expectedControl) {
                        return;
                    }

                    expect(() => singleText(container, 'Hello World!')).toThrow(
                        new Error(
                            `Found multiple elements with the text: Hello World!\n\n(If this is intentional, then use the \`*AllBy*\` variant of the query (like \`queryAllByText\`, \`getAllByText\`, or \`findAllByText\`)). Container: ${container}`
                        )
                    );
                }
            );

            it.each(singleFunctions)(
                'should return a single control',
                (_label, singleText) => {
                    if (getContainer() !== expectedControl) {
                        return;
                    }

                    const resultControl = singleText(
                        expectedControl,
                        'Hello World!'
                    );
                    expect(resultControl).toEqual(expectedControl);
                }
            );

            it('should wait for a single control', async () => {
                if (getContainer() !== expectedControl) {
                    return;
                }

                const resultControl = await findByText(
                    expectedControl,
                    'Hello World!'
                );
                expect(resultControl).toEqual(expectedControl);
            });

            it('should reject if multiple elements are found', async () => {
                const container = getContainer();
                if (container === expectedControl) {
                    return;
                }

                await expect(
                    findByText(container, 'Hello World!')
                ).rejects.toEqual(
                    getMultipleElementsFoundError(
                        'Found multiple elements with the text: Hello World!',
                        container
                    )
                );
            });

            it('should wait for a single control with findAllByText', async () => {
                if (getContainer() !== expectedControl) {
                    return;
                }

                const resultControl = await findAllByText(
                    expectedControl,
                    'Hello World!'
                );
                expect(resultControl).toEqual([expectedControl]);
            });

            it('should reject if multiple elements are found', async () => {
                const container = getContainer();
                if (container === expectedControl) {
                    return;
                }

                const resultControl = await findAllByText(
                    container,
                    'Hello World!'
                );
                expect(resultControl).toHaveLength(2);
                expect(resultControl).toEqual([
                    expectedControl,
                    duplicateControl,
                ]);
            });
        });
    });

    describe('under fake timers', () => {
        afterEach(() => {
            jest.useRealTimers();
        });

        it('findByText resolves when the text appears via a fake-clock timer', async () => {
            jest.useFakeTimers();
            const delayedControl = new TextBlock('text', 'Delayed!');
            setTimeout(() => {
                containerControl.addControl(delayedControl, 0, 1);
            }, 3000);

            const resultControl = await findByText(scene, 'Delayed!');

            expect(resultControl).toEqual(delayedControl);
        });
    });
});
