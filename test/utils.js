/**
 * Helpers shared by the InputScrollView test suites.
 *
 * index.js reads Platform.OS once at require time, so every test that needs a
 * given platform must load the module through `load(platform)`, which resets
 * the module registry first.
 */

const TOP_OFFSET = 30;

function load(platform) {
    process.env.MOCK_PLATFORM_OS = platform;
    jest.resetModules();

    const React = require('react');
    const renderer = require('react-test-renderer');
    const ReactNative = require('react-native');
    const TextInputState = require('react-native/Libraries/Components/TextInput/TextInputState');
    const InputScrollView = require('../index').default;

    ReactNative.Keyboard.reset();
    TextInputState.reset();

    return { React, renderer, ReactNative, TextInputState, InputScrollView };
}

function createScrollViewMock() {
    return {
        scrollTo: jest.fn(),
        scrollToEnd: jest.fn(),
        scrollResponderScrollNativeHandleToKeyboard: jest.fn(),
        _innerViewRef: {
            measureInWindow: callback => callback(0, TOP_OFFSET, 300, 500),
        },
    };
}

// Renders InputScrollView and returns its instance together with the mocked
// native ScrollView node it talks to. `children` may be a factory taking the
// freshly loaded React, since the module registry is reset on every render.
function render({ platform = 'ios', props = {}, children = null } = {}) {
    const { React, renderer, ReactNative, TextInputState, InputScrollView } = load(platform);
    const scrollView = createScrollViewMock();

    let tree;
    renderer.act(() => {
        tree = renderer.create(
            React.createElement(InputScrollView, props, typeof children === 'function' ? children(React) : children),
            { createNodeMock: element => (element.type === 'ScrollView' ? scrollView : null) }
        );
    });

    return {
        React,
        renderer,
        ReactNative,
        TextInputState,
        InputScrollView,
        tree,
        scrollView,
        instance: tree.getInstance(),
    };
}

// A fake react-native internal fiber node, as read by getProps().
function targetInst(props) {
    return { memoizedProps: props };
}

// The pre react-native 0.49 shape of the same node.
function legacyTargetInst(props) {
    return { _currentElement: { props } };
}

module.exports = {
    TOP_OFFSET,
    load,
    render,
    createScrollViewMock,
    targetInst,
    legacyTargetInst,
};
