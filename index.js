/**
 * @providesModule InputScrollView
 * @author Junjie.Bai
 * @license MIT
 */

import React, { Component } from 'react';
import PropTypes from 'prop-types';
import {
    StyleSheet,
    View,
    ScrollView,
    TextInput,
    KeyboardAvoidingView,
    Keyboard,
    Platform,
} from 'react-native';
import TextInputState from 'react-native/Libraries/Components/TextInput/TextInputState';

const isIOS = Platform.OS === 'ios';

// 测量输入框光标位置的超时时间，超时后重置测量状态，避免组件永久卡在测量状态
const MEASURE_TIMEOUT = 1000;

function warn(message) {
    if (typeof __DEV__ === 'undefined' || __DEV__) {
        console.warn(`[InputScrollView] ${message}`);
    }
}

let debounce;

if (isIOS) {
    debounce = function(func, wait) {
        wait = wait || 0;
        let id, count;
        let action = function(event) {
            if (count) {
                count--;
                id = requestAnimationFrame(() => action.call(this, event));
            } else {
                func.call(this, event);
            }
        };
        return function({ ...event }) {
            cancelAnimationFrame(id);
            count = wait;
            action.call(this, event);
        };
    };
} else {
    debounce = function(func, wait) {
        wait = wait || 0;
        let id, count;
        let action = function(event) {
            if (count) {
                count--;
                id = setTimeout(() => action.call(this, event));
            } else {
                func.call(this, event);
            }
        };
        return function({ ...event }) {
            clearTimeout(id);
            count = wait;
            action.call(this, event);
        };
    };
}

export default class extends Component {
    static propTypes = {
        keyboardOffset: PropTypes.number,
        multilineInputStyle: PropTypes.oneOfType([
            PropTypes.object,
            PropTypes.array,
            PropTypes.number,
        ]),
    };

    static defaultProps = {
        keyboardOffset: 40,
        multilineInputStyle: { fontSize: 17 },
    };

    state = {
        measureInputVisible: false,
        measureInputValue: '',
        measureInputWidth: 0,
        contentBottomOffset: 0,
    };

    componentWillMount() {
        this._root = null;
        this._measureCallback = null;
        this._measureTimer = null;
        this._keyboardShow = false;
        this._topOffset = 0;
        this._inputInfoMap = {};
        this._timers = [];
        this._mounted = true;

        this._addListener();
        this._extendScrollViewFunc();
    }

    componentWillUnmount() {
        this._mounted = false;
        this._removeListener();
        this._clearTimers();
    }

    render() {
        const {
            keyboardOffset,
            multilineInputStyle,
            children,
            ...otherProps,
        } = this.props;

        const {
            measureInputVisible,
            measureInputValue,
            measureInputWidth,
            contentBottomOffset,
        } = this.state;

        const newChildren = this._cloneDeepComponents(children);

        return (
            <KeyboardAvoidingView behavior={isIOS ? 'padding' : null}>
                <View style={styles.wrap}>
                    <ScrollView ref={this._onRef}
                                onMomentumScrollEnd={this._onMomentumScrollEnd}
                                onFocusCapture={this._onFocus} {...otherProps}>
                        <View style={{ marginBottom: contentBottomOffset }}
                              onStartShouldSetResponderCapture={isIOS ? this._onTouchStart : null}
                              onResponderMove={this._onTouchMove}
                              onResponderRelease={this._onTouchEnd}>
                            {newChildren}
                            <View style={styles.hidden}
                                  pointerEvents="none">
                                {
                                    measureInputVisible &&
                                    <TextInput style={[multilineInputStyle, { width: measureInputWidth }]}
                                               value={measureInputValue}
                                               onContentSizeChange={this._onContentSizeChangeMeasureInput}
                                               editable={false}
                                               multiline />
                                }
                            </View>
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        );
    }

    _addListener() {
        this._keyboardShowListener = Keyboard.addListener(isIOS ? 'keyboardWillShow' : 'keyboardDidShow', this._onKeyboardShow);
        this._keyboardHideListener = Keyboard.addListener(isIOS ? 'keyboardWillHide' : 'keyboardDidHide', this._onKeyboardHide);
    }

    _removeListener() {
        this._keyboardShowListener && this._keyboardShowListener.remove();
        this._keyboardHideListener && this._keyboardHideListener.remove();
        this._keyboardShowListener = null;
        this._keyboardHideListener = null;
    }

    // 记录所有定时器，卸载时统一清除，避免在卸载后访问已销毁的 ScrollView
    _setTimeout(func, wait) {
        const id = setTimeout(() => {
            this._timers = this._timers.filter(timerId => timerId !== id);
            if (!this._mounted) return;
            func();
        }, wait);
        this._timers.push(id);
        return id;
    }

    _clearTimers() {
        this._timers.forEach(clearTimeout);
        this._timers = [];
        clearTimeout(this._measureTimer);
        this._measureTimer = null;
        this._measureCallback = null;
    }

    _extendScrollViewFunc() {
        const funcArray = [
            'scrollTo',
            'scrollToEnd',
        ];

        funcArray.forEach(funcName => {
            this[funcName] = (...args) => {
                if (!this._root) {
                    warn(`${funcName}() was called before the inner ScrollView was mounted, or after it was unmounted. The call was ignored.`);
                    return;
                }

                if (typeof this._root[funcName] !== 'function') {
                    warn(`The inner ScrollView does not implement ${funcName}(). The call was ignored.`);
                    return;
                }

                return this._root[funcName](...args);
            };
        });
    }

    _cloneDeepComponents(Component) {
        if (isArray(Component)) {
            return Component.map(subComponent => this._cloneDeepComponents(subComponent));
        } else if (Component && Component.props && Component.props.children) {
            const newComponent = { ...Component };
            newComponent.props = { ...Component.props };
            newComponent.props.children = this._cloneDeepComponents(Component.props.children);
            return newComponent;
        } else if (Component && Component.props && Component.props.multiline) {
            const newComponent = { ...Component };
            newComponent.props = { ...Component.props };
            return this._addMultilineHandle(newComponent);
        } else {
            return Component;
        }
    }

    _addMultilineHandle(Component) {
        const onChange = Component.props.onChange;
        const onSelectionChange = Component.props.onSelectionChange;
        const onContentSizeChange = Component.props.onContentSizeChange;

        // 内部处理器抛出的错误不会被吞掉，但也不能阻止使用者的处理器被调用，
        // 所以使用 finally 来调用使用者的处理器
        Component.props.onChange = (event) => {
            try {
                this._onChange(event);
            } finally {
                onChange &&
                onChange(event);
            }
        };

        Component.props.onSelectionChange = ({ ...event }) => {
            try {
                if (isIOS) {
                    // 确保处理代码在 onChange 之后执行
                    // release 版本必须使用 requestAnimationFrame
                    requestAnimationFrame(() => this._onSelectionChange(event));
                } else {
                    setTimeout(() => this._onSelectionChange(event));
                }
            } finally {
                onSelectionChange &&
                onSelectionChange(event);
            }
        };

        Component.props.onContentSizeChange = ({ ...event }) => {
            try {
                this._onContentSizeChange(event);
            } finally {
                onContentSizeChange &&
                onContentSizeChange(event);
            }
        };

        return Component;
    }

    _getInputInfo(target) {
        return this._inputInfoMap[target] = this._inputInfoMap[target] || {};
    }

    _measureCursorPosition(text, width, callback) {
        this._measureCallback = callback;
        clearTimeout(this._measureTimer);
        // 如果测量用的 TextInput 始终没有触发 onContentSizeChange，
        // 则重置测量状态，否则后续的测量请求都会被忽略
        this._measureTimer = this._setTimeout(() => {
            if (!this._measureCallback) return;
            this._measureCallback = null;
            warn('Measuring the cursor position timed out, the scroll position may be inaccurate.');
            this.setState({ measureInputVisible: false });
        }, MEASURE_TIMEOUT);
        this.setState({
            measureInputVisible: true,
            measureInputValue: text,
            measureInputWidth: width,
        });
    }

    // 这里必须使用防抖函数
    // 因为在真机上，当行数增多时，每调整一次 measureInputValue 的值，onContentSizeChange 都会触发多次。
    // 如果不使用防抖函数，那么在 onContentSizeChange 第一次触发时，measureInputVisible 就会被设置为 false，导致无法获取正确的值。
    // 但在模拟器上没有这个问题。
    _onContentSizeChangeMeasureInput = debounce(({nativeEvent:event}) => {
        if (!this._mounted || !this._measureCallback) return;
        const callback = this._measureCallback;
        this._measureCallback = null;
        clearTimeout(this._measureTimer);
        this._measureTimer = null;
        this.setState({ measureInputVisible: false });
        callback(event.contentSize.height);
    }, 3);

    _onRef = root => {
        if (!root) {
            this._root = null;
            return;
        }

        this._root = root;

        this._setTimeout(() => {
            const innerView = root._innerViewRef;

            // _innerViewRef 是 ScrollView 的私有属性，在部分 react-native 版本中可能不存在
            if (!innerView || typeof innerView.measureInWindow !== 'function') {
                warn('Unable to measure the ScrollView, this version of react-native may be unsupported. Scrolling to the focused input may be inaccurate.');
                return;
            }

            innerView.measureInWindow((x, y) => {
                if (typeof y !== 'number') return;
                this._topOffset = y;
            });
        });
    };

    _onMomentumScrollEnd = ({nativeEvent:event}) => {
        if (!this._keyboardShow) return;
        const contentBottomOffset = Math.max(
            0,
            this.state.contentBottomOffset +
            event.layoutMeasurement.height + // layoutMeasurement 可视区域的大小
            event.contentOffset.y -
            event.contentSize.height
        );
        this.setState({ contentBottomOffset });
    };

    _scrollToKeyboardRequest = () => {
        // 该方法可能在定时器或动画帧中被延迟调用，此时组件可能已经卸载
        if (!this._mounted) return;
        if (!this._keyboardShow) return;

        const curFocusTarget = TextInputState.currentlyFocusedField();
        if (!curFocusTarget) return;

        const { text, selectionEnd, width, height } = this._getInputInfo(curFocusTarget);
        const cursorAtLastLine = !text ||
            selectionEnd === undefined ||
            text.length === selectionEnd;

        if (cursorAtLastLine) {
            return this._scrollToKeyboard(curFocusTarget, 0);
        }

        // 光标位置的测量依赖 onContentSizeChange 提供的尺寸，
        // 如果尺寸还未知，则退化为滚动到输入框底部
        if (typeof width !== 'number' || typeof height !== 'number') {
            return this._scrollToKeyboard(curFocusTarget, 0);
        }

        this._measureCursorPosition(
            text.substr(0, selectionEnd),
            width,
            cursorRelativeTopOffset => {
                this._scrollToKeyboard(
                    curFocusTarget,
                    Math.max(0, height - cursorRelativeTopOffset)
                );
            }
        );
    };

    _scrollToKeyboard = (target, offset) => {
        if (!this._root || typeof this._root.scrollResponderScrollNativeHandleToKeyboard !== 'function') {
            warn('Unable to scroll to the focused input because the inner ScrollView is not available.');
            return;
        }

        const toKeyboardOffset = this._topOffset + this.props.keyboardOffset - offset;
        this._root.scrollResponderScrollNativeHandleToKeyboard(target, toKeyboardOffset, true);
    };

    _onKeyboardShow = () => {
        this._keyboardShow = true;
        this._scrollToKeyboardRequest();
    };

    _onKeyboardHide = () => {
        this._keyboardShow = false;
        let atBottom = !!this.state.contentBottomOffset;
        this.setState({ contentBottomOffset: 0 }, () => {
            if (atBottom) {
                this._setTimeout(() => {
                    this.scrollToEnd({ animated: true });
                });
            }
        });
    };

    // 这个方法是为了防止 ScrollView 在滑动结束后触发 TextInput 的 focus 事件
    _onTouchStart = ({ ...event }) => {
        const target = event.target || event.currentTarget;
        if (target === TextInputState.currentlyFocusedField()) return false;

        const targetInst = event._targetInst;
        if (!targetInst) {
            warn('The touch event carries no internal instance, unable to detect whether the touched view is a TextInput.');
            return false;
        }

        const uiViewClassName = targetInst.type || // >= react-native 0.49
            (targetInst.viewConfig && targetInst.viewConfig.uiViewClassName); // <= react-native 0.48

        if (!uiViewClassName) {
            warn('Unable to resolve the class name of the touched view, this version of react-native may be unsupported.');
            return false;
        }

        return uiViewClassName === 'RCTTextField' || uiViewClassName === 'RCTTextView';
    };

    // 在单行 TextInput 中
    // onFocus 在 keyboardWillShow 与 keyboardDidShow 之前触发
    // 在多行 TextInput 中
    // onFocus 在 keyboardDidShow 之前触发
    // onFocus 在 keyboardWillShow 之后触发
    _onFocus = ({ ...event }) => {
        // 当 onStartShouldSetResponderCapture 返回 true 时
        // 被激活的 TextInput 无法使用 Keyboard.dismiss() 来收起键盘
        // TextInputState.currentlyFocusedField() 也无法获取当前焦点ID
        // 原因可能是系统并未判定 TextInput 获取焦点，这可能是一个 bug
        // 通常需要在 onStartShouldSetResponderCapture 返回 false 的情况下再点击一次 TextInput 才能恢复正常
        // 所以这里手动再设置一次焦点
        const target = event.target || event.currentTarget;
        TextInputState.focusTextInput(target);

        const inputInfo = this._getInputInfo(target);
        const props = getProps(event._targetInst);
        const multiline = props.multiline;

        if (multiline) {
            if (inputInfo.text === undefined) {
                inputInfo.text = props.value;
            }

            if (!isIOS) return;

            inputInfo.onFocusRequireScroll = true;
            this._setTimeout(() => {
                // 如果 onSelectionChange 没有触发，则在这里执行
                if (this._keyboardShow && inputInfo.onFocusRequireScroll) {
                    inputInfo.onFocusRequireScroll = false;
                    this._scrollToKeyboardRequest();
                }
            }, 250);
        } else {
            if (isIOS) this._scrollToKeyboardRequest();
        }
    };

    // onChange 在 onContentSizeChange 之前触发
    // onChange 在 onSelectionChange 之后触发
    _onChange = ({ ...event }) => {
        const target = event.target || event.currentTarget;
        const inputInfo = this._getInputInfo(target);
        inputInfo.text = event.nativeEvent.text;
    }

    // onSelectionChange 在 keyboardDidShow 之前触发
    // onSelectionChange 在 onContentSizeChange 之前触发
    // onSelectionChange 在 onFocus 之后触发
    _onSelectionChange = ({ ...event }) => {
        const target = event.target || event.currentTarget;
        const inputInfo = this._getInputInfo(target);
        inputInfo.selectionEnd = event.nativeEvent.selection.end;
        if (inputInfo.text === undefined) {
            inputInfo.text = getProps(event._targetInst).value;
        }

        if (!isIOS) return;

        if (inputInfo.onFocusRequireScroll) {
            inputInfo.onFocusRequireScroll = false;
            this._scrollToKeyboardRequest();
        }
    };

    // 使用防抖函数有两个目的
    // - 确保 scrollToKeyboardRequest 在 onSelectionChange 之后执行
    // - 短时间内不会重复执行 onContentSizeChange，因为当一次粘贴进许多行文本时，可能会连续触发多次 onContentSizeChange
    _onContentSizeChange = debounce(({ ...event }) => {
        const target = event.target || event.currentTarget;
        const inputInfo = this._getInputInfo(target);
        inputInfo.width = event.nativeEvent.contentSize.width;
        inputInfo.height = event.nativeEvent.contentSize.height;
        if (inputInfo.text === undefined) {
            inputInfo.text = getProps(event._targetInst).value;
        }
        this._scrollToKeyboardRequest(true);
    }, 2);
}

function getProps(targetNode) {
    const props = targetNode &&
        (targetNode.memoizedProps || // >= react-native 0.49
            (targetNode._currentElement && targetNode._currentElement.props)); // <= react-native 0.48

    if (!props) {
        warn('Unable to read the props of the TextInput, this version of react-native may be unsupported.');
        return {};
    }

    return props;
}

function isArray(arr) {
    return Object.prototype.toString.call(arr) === '[object Array]';
}

const styles = StyleSheet.create({
    wrap: {
        height: '100%',
    },

    hidden: {
        position: 'absolute',
        top: 0,
        left: 0,
        opacity: 0,
    },
});
