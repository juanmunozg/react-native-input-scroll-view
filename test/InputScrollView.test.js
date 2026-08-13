const { TOP_OFFSET, load, render, targetInst, legacyTargetInst } = require('./utils');

function nativeEvent(event) {
    return { nativeEvent: event };
}

describe('rendering', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('wraps the children in a KeyboardAvoidingView padding behavior on iOS', () => {
        const { tree } = render({ platform: 'ios' });
        expect(tree.root.findByType('KeyboardAvoidingView').props.behavior).toBe('padding');
    });

    it('disables the KeyboardAvoidingView behavior on Android', () => {
        const { tree } = render({ platform: 'android' });
        expect(tree.root.findByType('KeyboardAvoidingView').props.behavior).toBeNull();
    });

    it('forwards unknown props to the inner ScrollView', () => {
        const { tree } = render({ props: { keyboardOffset: 10, testID: 'scroll', scrollEnabled: false } });
        const scrollView = tree.root.findByType('ScrollView');
        expect(scrollView.props.testID).toBe('scroll');
        expect(scrollView.props.scrollEnabled).toBe(false);
        expect(scrollView.props.keyboardOffset).toBeUndefined();
        expect(scrollView.props.multilineInputStyle).toBeUndefined();
    });

    it('only captures touch start on iOS', () => {
        const ios = render({ platform: 'ios' });
        const android = render({ platform: 'android' });
        const contentView = ({ tree }) => tree.root.findAllByType('View')[1];
        expect(typeof contentView(ios).props.onStartShouldSetResponderCapture).toBe('function');
        expect(contentView(android).props.onStartShouldSetResponderCapture).toBeNull();
    });

    it('renders no measuring input until a measurement is requested', () => {
        const { tree, instance, renderer } = render();
        expect(tree.root.findAllByType('TextInput')).toHaveLength(0);

        renderer.act(() => {
            instance._measureCursorPosition('hello', 120, () => {});
        });

        const measureInput = tree.root.findByType('TextInput');
        expect(measureInput.props.value).toBe('hello');
        expect(measureInput.props.editable).toBe(false);
        expect(measureInput.props.multiline).toBe(true);
        expect(measureInput.props.style).toEqual([{ fontSize: 17 }, { width: 120 }]);
    });

    it('applies the bottom offset kept in state to the content wrapper', () => {
        const { tree, instance, renderer } = render();
        renderer.act(() => instance.setState({ contentBottomOffset: 42 }));
        expect(tree.root.findAllByType('View')[1].props.style).toEqual({ marginBottom: 42 });
    });
});

describe('keyboard listeners', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('subscribes to the will* keyboard events on iOS', () => {
        const { ReactNative } = render({ platform: 'ios' });
        expect(ReactNative.Keyboard.getListeners().map(l => l.eventName))
            .toEqual(['keyboardWillShow', 'keyboardWillHide']);
    });

    it('subscribes to the did* keyboard events on Android', () => {
        const { ReactNative } = render({ platform: 'android' });
        expect(ReactNative.Keyboard.getListeners().map(l => l.eventName))
            .toEqual(['keyboardDidShow', 'keyboardDidHide']);
    });

    it('removes the listeners on unmount and tolerates a second removal', () => {
        const { ReactNative, tree, instance, renderer } = render();
        renderer.act(() => tree.unmount());
        expect(ReactNative.Keyboard.getListeners().every(l => l.removed)).toBe(true);
        expect(() => instance._removeListener()).not.toThrow();
    });

    it('tracks the keyboard visibility', () => {
        const { ReactNative, instance } = render();
        expect(instance._keyboardShow).toBe(false);

        ReactNative.Keyboard.emit('keyboardWillShow');
        expect(instance._keyboardShow).toBe(true);

        ReactNative.Keyboard.emit('keyboardWillHide');
        expect(instance._keyboardShow).toBe(false);
    });
});

describe('ScrollView delegation', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('exposes scrollTo and scrollToEnd on the component', () => {
        const { instance, scrollView } = render();
        instance.scrollTo({ y: 10 });
        instance.scrollToEnd({ animated: false });
        expect(scrollView.scrollTo).toHaveBeenCalledWith({ y: 10 });
        expect(scrollView.scrollToEnd).toHaveBeenCalledWith({ animated: false });
    });

    it('measures the top offset of the scroll view once it is mounted', () => {
        const { instance } = render();
        expect(instance._topOffset).toBe(0);
        jest.runOnlyPendingTimers();
        expect(instance._topOffset).toBe(TOP_OFFSET);
    });

    it('ignores a null ref', () => {
        const { instance, scrollView } = render();
        instance._onRef(null);
        expect(instance._root).toBe(scrollView);
    });
});

describe('_cloneDeepComponents', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('leaves single line inputs untouched', () => {
        const { React, instance } = render();
        const input = React.createElement('TextInput', { onChange: () => {} });
        expect(instance._cloneDeepComponents(input)).toBe(input);
    });

    it('returns primitive children as is', () => {
        const { instance } = render();
        expect(instance._cloneDeepComponents(null)).toBeNull();
        expect(instance._cloneDeepComponents('text')).toBe('text');
    });

    it('clones multiline inputs instead of mutating the original element', () => {
        const { React, instance } = render();
        const input = React.createElement('TextInput', { multiline: true });
        const clone = instance._cloneDeepComponents(input);
        expect(clone).not.toBe(input);
        expect(input.props.onChange).toBeUndefined();
        expect(typeof clone.props.onChange).toBe('function');
        expect(typeof clone.props.onSelectionChange).toBe('function');
        expect(typeof clone.props.onContentSizeChange).toBe('function');
    });

    it('walks arrays and nested children', () => {
        const { React, instance } = render();
        const tree = [
            React.createElement('View', { key: 'a' },
                React.createElement('TextInput', { multiline: true })),
            React.createElement('TextInput', { key: 'b', multiline: true }),
        ];
        const clone = instance._cloneDeepComponents(tree);
        expect(typeof clone[0].props.children.props.onChange).toBe('function');
        expect(typeof clone[1].props.onChange).toBe('function');
        expect(tree[0].props.children.props.onChange).toBeUndefined();
    });

    it('handles multiline children through render', () => {
        const { tree } = render({
            children: React => React.createElement('TextInput', { multiline: true, value: 'hi' }),
        });
        const input = tree.root.findByType('TextInput');
        expect(typeof input.props.onChange).toBe('function');
    });
});

describe('_addMultilineHandle', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('keeps calling the handlers supplied by the user', () => {
        const { React, instance } = render();
        const onChange = jest.fn();
        const onSelectionChange = jest.fn();
        const onContentSizeChange = jest.fn();
        const clone = instance._cloneDeepComponents(React.createElement('TextInput', {
            multiline: true,
            onChange,
            onSelectionChange,
            onContentSizeChange,
        }));

        clone.props.onChange({ target: 1, nativeEvent: { text: 'a' } });
        clone.props.onSelectionChange({ target: 1, nativeEvent: { selection: { end: 1 } }, _targetInst: targetInst({}) });
        clone.props.onContentSizeChange({ target: 1, nativeEvent: { contentSize: { width: 2, height: 3 } }, _targetInst: targetInst({}) });
        jest.runAllTimers();

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onSelectionChange).toHaveBeenCalledTimes(1);
        expect(onContentSizeChange).toHaveBeenCalledTimes(1);
        expect(instance._getInputInfo(1).text).toBe('a');
        expect(instance._getInputInfo(1).selectionEnd).toBe(1);
    });

    it('works without any user supplied handler', () => {
        const { React, instance } = render();
        const clone = instance._cloneDeepComponents(React.createElement('TextInput', { multiline: true }));
        expect(() => {
            clone.props.onChange({ target: 2, nativeEvent: { text: 'b' } });
            clone.props.onSelectionChange({ target: 2, nativeEvent: { selection: { end: 1 } }, _targetInst: targetInst({}) });
            clone.props.onContentSizeChange({ target: 2, nativeEvent: { contentSize: { width: 1, height: 1 } }, _targetInst: targetInst({}) });
            jest.runAllTimers();
        }).not.toThrow();
    });
});

describe('_getInputInfo', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('lazily creates and then reuses the record of a target', () => {
        const { instance } = render();
        const info = instance._getInputInfo(7);
        expect(info).toEqual({});
        info.text = 'kept';
        expect(instance._getInputInfo(7)).toBe(info);
        expect(instance._getInputInfo(8)).not.toBe(info);
    });
});

describe('_onMomentumScrollEnd', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const scrollEvent = (layoutHeight, offsetY, contentHeight) => nativeEvent({
        layoutMeasurement: { height: layoutHeight },
        contentOffset: { y: offsetY },
        contentSize: { height: contentHeight },
    });

    it('does nothing while the keyboard is hidden', () => {
        const { instance, renderer } = render();
        renderer.act(() => instance._onMomentumScrollEnd(scrollEvent(300, 200, 400)));
        expect(instance.state.contentBottomOffset).toBe(0);
    });

    it('grows the bottom offset by the amount scrolled past the content', () => {
        const { instance, renderer, ReactNative } = render();
        ReactNative.Keyboard.emit('keyboardWillShow');
        renderer.act(() => instance._onMomentumScrollEnd(scrollEvent(300, 200, 400)));
        expect(instance.state.contentBottomOffset).toBe(100);
    });

    it('never becomes negative', () => {
        const { instance, renderer, ReactNative } = render();
        ReactNative.Keyboard.emit('keyboardWillShow');
        renderer.act(() => instance._onMomentumScrollEnd(scrollEvent(100, 0, 400)));
        expect(instance.state.contentBottomOffset).toBe(0);
    });
});

describe('keyboard hide', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('resets the bottom offset and scrolls back to the end when one was applied', () => {
        const { instance, renderer, scrollView, ReactNative } = render();
        ReactNative.Keyboard.emit('keyboardWillShow');
        renderer.act(() => instance.setState({ contentBottomOffset: 50 }));

        renderer.act(() => ReactNative.Keyboard.emit('keyboardWillHide'));
        renderer.act(() => jest.runAllTimers());

        expect(instance.state.contentBottomOffset).toBe(0);
        expect(scrollView.scrollToEnd).toHaveBeenCalledWith({ animated: true });
    });

    it('does not scroll when no bottom offset was applied', () => {
        const { instance, renderer, scrollView, ReactNative } = render();
        renderer.act(() => ReactNative.Keyboard.emit('keyboardWillHide'));
        renderer.act(() => jest.runAllTimers());
        expect(instance.state.contentBottomOffset).toBe(0);
        expect(scrollView.scrollToEnd).not.toHaveBeenCalled();
    });
});

describe('_scrollToKeyboardRequest', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('does nothing while the keyboard is hidden', () => {
        const { instance, scrollView } = render();
        instance._scrollToKeyboardRequest();
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).not.toHaveBeenCalled();
    });

    it('does nothing when no input is focused', () => {
        const { instance, scrollView, ReactNative } = render();
        ReactNative.Keyboard.emit('keyboardWillShow');
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).not.toHaveBeenCalled();
    });

    it('scrolls straight to the keyboard when the cursor is on the last line', () => {
        const { instance, scrollView, ReactNative, TextInputState } = render({ props: { keyboardOffset: 20 } });
        jest.runOnlyPendingTimers(); // resolve the top offset measurement
        TextInputState.focusTextInput(11);
        Object.assign(instance._getInputInfo(11), { text: 'abc', selectionEnd: 3, width: 100, height: 40 });

        ReactNative.Keyboard.emit('keyboardWillShow');

        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard)
            .toHaveBeenCalledWith(11, TOP_OFFSET + 20, true);
    });

    it('measures the cursor position before scrolling when the cursor is not at the end', () => {
        const { instance, renderer, scrollView, ReactNative, TextInputState, tree } =
            render({ props: { keyboardOffset: 20 } });
        jest.runOnlyPendingTimers();
        TextInputState.focusTextInput(12);
        Object.assign(instance._getInputInfo(12), {
            text: 'line1\nline2',
            selectionEnd: 5,
            width: 100,
            height: 40,
        });

        renderer.act(() => ReactNative.Keyboard.emit('keyboardWillShow'));

        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).not.toHaveBeenCalled();
        expect(instance.state.measureInputVisible).toBe(true);
        expect(instance.state.measureInputValue).toBe('line1');
        expect(instance.state.measureInputWidth).toBe(100);

        renderer.act(() => {
            tree.root.findByType('TextInput').props
                .onContentSizeChange(nativeEvent({ contentSize: { height: 15 } }));
        });
        renderer.act(() => jest.runAllTimers());

        // height (40) - measured cursor top offset (15) = 25 raised above the keyboard
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard)
            .toHaveBeenCalledWith(12, TOP_OFFSET + 20 - 25, true);
        expect(instance.state.measureInputVisible).toBe(false);
    });

    it('ignores measurement results that nobody asked for', () => {
        const { instance, renderer } = render();
        renderer.act(() => {
            instance._onContentSizeChangeMeasureInput(nativeEvent({ contentSize: { height: 10 } }));
        });
        renderer.act(() => jest.runAllTimers());
        expect(instance.state.measureInputVisible).toBe(false);
    });
});

describe('_onTouchStart', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('lets the scroll view capture touches on text inputs that are not focused', () => {
        const { instance } = render();
        expect(instance._onTouchStart({ target: 3, _targetInst: { type: 'RCTTextField' } })).toBe(true);
        expect(instance._onTouchStart({ target: 3, _targetInst: { type: 'RCTTextView' } })).toBe(true);
    });

    it('ignores non text nodes', () => {
        const { instance } = render();
        expect(instance._onTouchStart({ target: 3, _targetInst: { type: 'RCTView' } })).toBe(false);
    });

    it('reads the view class name of older react-native versions', () => {
        const { instance } = render();
        const event = { target: 3, _targetInst: { viewConfig: { uiViewClassName: 'RCTTextField' } } };
        expect(instance._onTouchStart(event)).toBe(true);
    });

    it('does not capture touches on the already focused input', () => {
        const { instance, TextInputState } = render();
        TextInputState.focusTextInput(4);
        expect(instance._onTouchStart({ target: 4, _targetInst: { type: 'RCTTextField' } })).toBe(false);
    });

    it('falls back to currentTarget', () => {
        const { instance, TextInputState } = render();
        TextInputState.focusTextInput(5);
        expect(instance._onTouchStart({ currentTarget: 5, _targetInst: { type: 'RCTTextField' } })).toBe(false);
    });
});

describe('_onFocus', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('restores the native focus state of the touched input', () => {
        const { instance, TextInputState } = render();
        instance._onFocus({ target: 21, _targetInst: targetInst({ multiline: false }) });
        expect(TextInputState.currentlyFocusedField()).toBe(21);
    });

    it('scrolls single line inputs to the keyboard on iOS', () => {
        const { instance, scrollView, ReactNative } = render({ platform: 'ios' });
        jest.runOnlyPendingTimers();
        ReactNative.Keyboard.emit('keyboardWillShow');

        instance._onFocus({ target: 22, _targetInst: targetInst({ multiline: false }) });

        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard)
            .toHaveBeenCalledWith(22, TOP_OFFSET + 40, true);
    });

    it('does not scroll single line inputs on Android', () => {
        const { instance, scrollView, ReactNative } = render({ platform: 'android' });
        jest.runOnlyPendingTimers();
        ReactNative.Keyboard.emit('keyboardDidShow');

        instance._onFocus({ target: 23, _targetInst: targetInst({ multiline: false }) });

        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).not.toHaveBeenCalled();
    });

    it('seeds the text of a multiline input from its props', () => {
        const { instance } = render();
        instance._onFocus({ target: 24, _targetInst: targetInst({ multiline: true, value: 'seed' }) });
        expect(instance._getInputInfo(24).text).toBe('seed');
    });

    it('supports the fiber shape of react-native 0.48 and older', () => {
        const { instance } = render();
        instance._onFocus({ target: 25, _targetInst: legacyTargetInst({ multiline: true, value: 'legacy' }) });
        expect(instance._getInputInfo(25).text).toBe('legacy');
    });

    it('scrolls a multiline input after the delay when onSelectionChange never fires', () => {
        const { instance, scrollView, ReactNative } = render({ platform: 'ios' });
        jest.runOnlyPendingTimers();
        ReactNative.Keyboard.emit('keyboardWillShow');

        instance._onFocus({ target: 26, _targetInst: targetInst({ multiline: true, value: '' }) });
        expect(instance._getInputInfo(26).onFocusRequireScroll).toBe(true);

        jest.advanceTimersByTime(250);

        expect(instance._getInputInfo(26).onFocusRequireScroll).toBe(false);
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard)
            .toHaveBeenCalledWith(26, TOP_OFFSET + 40, true);
    });

    it('does not schedule the delayed scroll for multiline inputs on Android', () => {
        const { instance } = render({ platform: 'android' });
        instance._onFocus({ target: 27, _targetInst: targetInst({ multiline: true, value: '' }) });
        expect(instance._getInputInfo(27).onFocusRequireScroll).toBeUndefined();
    });
});

describe('_onSelectionChange', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const selectionEvent = (target, end, props = {}) => ({
        target,
        _targetInst: targetInst(props),
        nativeEvent: { selection: { end } },
    });

    it('stores the selection end and the text of the input', () => {
        const { instance } = render();
        instance._onSelectionChange(selectionEvent(31, 2, { value: 'abc' }));
        expect(instance._getInputInfo(31)).toMatchObject({ selectionEnd: 2, text: 'abc' });
    });

    it('keeps the text already tracked by onChange', () => {
        const { instance } = render();
        instance._onChange({ target: 32, nativeEvent: { text: 'typed' } });
        instance._onSelectionChange(selectionEvent(32, 5, { value: 'stale' }));
        expect(instance._getInputInfo(32).text).toBe('typed');
    });

    it('performs the scroll pending since onFocus on iOS', () => {
        const { instance, scrollView, ReactNative, TextInputState } = render({ platform: 'ios' });
        jest.runOnlyPendingTimers();
        ReactNative.Keyboard.emit('keyboardWillShow');
        TextInputState.focusTextInput(33);
        instance._getInputInfo(33).onFocusRequireScroll = true;

        instance._onSelectionChange(selectionEvent(33, 0, { value: '' }));

        expect(instance._getInputInfo(33).onFocusRequireScroll).toBe(false);
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).toHaveBeenCalled();
    });

    it('does not scroll on Android', () => {
        const { instance, scrollView, ReactNative } = render({ platform: 'android' });
        jest.runOnlyPendingTimers();
        ReactNative.Keyboard.emit('keyboardDidShow');
        instance._getInputInfo(34).onFocusRequireScroll = true;

        instance._onSelectionChange(selectionEvent(34, 0, { value: '' }));

        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).not.toHaveBeenCalled();
    });
});

describe('currentTarget fallback', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('is used by every handler when the event carries no target', () => {
        const { instance } = render();

        instance._onFocus({ currentTarget: 61, _targetInst: targetInst({ multiline: false }) });
        instance._onChange({ currentTarget: 61, nativeEvent: { text: 'typed' } });
        instance._onSelectionChange({
            currentTarget: 61,
            _targetInst: targetInst({}),
            nativeEvent: { selection: { end: 5 } },
        });
        instance._onContentSizeChange({
            currentTarget: 61,
            _targetInst: targetInst({}),
            nativeEvent: { contentSize: { width: 10, height: 20 } },
        });
        jest.runAllTimers();

        expect(instance._getInputInfo(61))
            .toMatchObject({ text: 'typed', selectionEnd: 5, width: 10, height: 20 });
    });
});

describe('_onContentSizeChange', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('records the measured size and requests a scroll', () => {
        const { instance, scrollView, ReactNative, TextInputState } = render();
        jest.runOnlyPendingTimers();
        TextInputState.focusTextInput(41);
        ReactNative.Keyboard.emit('keyboardWillShow');

        instance._onContentSizeChange({
            target: 41,
            _targetInst: targetInst({ value: 'text' }),
            nativeEvent: { contentSize: { width: 120, height: 60 } },
        });
        jest.runAllTimers();

        expect(instance._getInputInfo(41)).toMatchObject({ width: 120, height: 60, text: 'text' });
        expect(scrollView.scrollResponderScrollNativeHandleToKeyboard).toHaveBeenCalled();
    });
});
