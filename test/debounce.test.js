/**
 * index.js picks a requestAnimationFrame based debounce on iOS and a setTimeout
 * based one on Android. Both are exercised here through the handlers that use
 * them, since the helper itself is private.
 */

const { render, targetInst } = require('./utils');

function contentSizeEvent(target, height) {
    return {
        target,
        _targetInst: targetInst({ value: 'text' }),
        nativeEvent: { contentSize: { width: 100, height } },
    };
}

describe.each(['ios', 'android'])('debounced handlers on %s', platform => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('coalesces a burst of onContentSizeChange events into a single scroll request', () => {
        const { instance, scrollView, ReactNative, TextInputState } = render({ platform });
        jest.runAllTimers();
        TextInputState.focusTextInput(51);
        ReactNative.Keyboard.emit(platform === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow');
        scrollView.scrollResponderScrollNativeHandleToKeyboard.mockClear();

        instance._onContentSizeChange(contentSizeEvent(51, 20));
        instance._onContentSizeChange(contentSizeEvent(51, 40));
        instance._onContentSizeChange(contentSizeEvent(51, 60));
        jest.runAllTimers();

        expect(instance._getInputInfo(51).height).toBe(60);
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).toHaveBeenCalledTimes(1);
    });

    it('defers the measure input callback until the size stops changing', () => {
        const { instance, renderer } = render({ platform });
        const callback = jest.fn();

        renderer.act(() => instance._measureCursorPosition('abc', 100, callback));
        renderer.act(() => {
            instance._onContentSizeChangeMeasureInput({ nativeEvent: { contentSize: { height: 11 } } });
            instance._onContentSizeChangeMeasureInput({ nativeEvent: { contentSize: { height: 22 } } });
        });
        expect(callback).not.toHaveBeenCalled();

        renderer.act(() => jest.runAllTimers());

        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith(22);
        expect(instance.state.measureInputVisible).toBe(false);
    });

    it('defers onSelectionChange of a multiline input until after onChange', () => {
        const { React, instance } = render({ platform });
        const clone = instance._cloneDeepComponents(
            React.createElement('TextInput', { multiline: true, value: '' })
        );

        clone.props.onSelectionChange({
            target: 52,
            _targetInst: targetInst({ value: 'from props' }),
            nativeEvent: { selection: { end: 4 } },
        });
        expect(instance._getInputInfo(52).selectionEnd).toBeUndefined();

        jest.runAllTimers();

        expect(instance._getInputInfo(52)).toMatchObject({ selectionEnd: 4, text: 'from props' });
    });
});
