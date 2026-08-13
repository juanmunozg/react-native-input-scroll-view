/**
 * @providesModule InputScrollViewUtils
 * @license MIT
 */

import { Platform } from 'react-native';

export const isIOS = Platform.OS === 'ios';

// release 版本必须使用 requestAnimationFrame
const schedule = isIOS ? func => requestAnimationFrame(func) : func => setTimeout(func);
const cancelSchedule = isIOS ? id => cancelAnimationFrame(id) : id => clearTimeout(id);

export function defer(func) {
    return schedule(func);
}

export function debounce(func, wait) {
    wait = wait || 0;
    let id, count;
    let action = function(event) {
        if (count) {
            count--;
            id = schedule(() => action.call(this, event));
        } else {
            func.call(this, event);
        }
    };
    return function({ ...event }) {
        cancelSchedule(id);
        count = wait;
        action.call(this, event);
    };
}

export function getEventTarget(event) {
    return event.target || event.currentTarget;
}

export function getProps(targetNode) {
    return targetNode.memoizedProps || // >= react-native 0.49
        targetNode._currentElement.props; // <= react-native 0.48
}

// 调用自身的处理函数后，再调用使用者传入的同名处理函数
export function chainHandler(handler, nextHandler) {
    return ({ ...event }) => {
        handler(event);
        nextHandler &&
        nextHandler(event);
    };
}

export function deferHandler(handler) {
    return event => defer(() => handler(event));
}

export function cloneComponent(Component) {
    const newComponent = { ...Component };
    newComponent.props = { ...Component.props };
    return newComponent;
}
