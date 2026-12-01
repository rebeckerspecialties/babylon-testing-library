import { Vector2 } from '@babylonjs/core/Maths/math.vector';
import { Vector2WithInfo } from '@babylonjs/gui/2D/math2D';

export type EventMap = {
    pointerMove: {
        observableName: 'onPointerMoveObservable';
        defaultInit: Vector2;
    };
    pointerEnter: {
        observableName: 'onPointerEnterObservable';
        defaultInit: Vector2WithInfo;
    };
    pointerOut: {
        observableName: 'onPointerOutObservable';
        defaultInit: Vector2WithInfo;
    };
    pointerDown: {
        observableName: 'onPointerDownObservable';
        defaultInit: Vector2WithInfo;
    };
    pointerUp: {
        observableName: 'onPointerUpObservable';
        defaultInit: Vector2WithInfo;
    };
    pointerClick: {
        observableName: 'onPointerClickObservable';
        defaultInit: Vector2WithInfo;
    };
    wheel: {
        observableName: 'onWheelObservable';
        defaultInit: Vector2;
    };
};

const DEFAULT_VECTOR2_WITH_INFO = new Vector2WithInfo(Vector2.Zero());

export const eventMap: EventMap = {
    // onPointerMoveObservable carries plain Vector2 coordinates, unlike the
    // other pointer observables' Vector2WithInfo.
    pointerMove: {
        observableName: 'onPointerMoveObservable',
        defaultInit: Vector2.Zero(),
    },
    pointerEnter: {
        observableName: 'onPointerEnterObservable',
        defaultInit: DEFAULT_VECTOR2_WITH_INFO,
    },
    pointerOut: {
        observableName: 'onPointerOutObservable',
        defaultInit: DEFAULT_VECTOR2_WITH_INFO,
    },
    pointerDown: {
        observableName: 'onPointerDownObservable',
        defaultInit: DEFAULT_VECTOR2_WITH_INFO,
    },
    pointerUp: {
        observableName: 'onPointerUpObservable',
        defaultInit: DEFAULT_VECTOR2_WITH_INFO,
    },
    pointerClick: {
        observableName: 'onPointerClickObservable',
        defaultInit: DEFAULT_VECTOR2_WITH_INFO,
    },
    wheel: {
        observableName: 'onWheelObservable',
        defaultInit: Vector2.Zero(),
    },
};
