import type { AlertButton } from 'react-native';

/**
 * Browser version of Alert.alert with the same call shape. Two-button
 * confirmations map to window.confirm: OK runs the non-cancel button, Cancel
 * runs the cancel button.
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    const text = message ? `${title}\n\n${message}` : title;
    const list = buttons ?? [];
    const cancel = list.find((b) => b.style === 'cancel');
    const actions = list.filter((b) => b !== cancel);
    // Let the click that opened this finish before the blocking dialog appears.
    setTimeout(() => {
      if (actions.length === 0 || (actions.length === 1 && !cancel)) {
        window.alert(text);
        actions[0]?.onPress?.();
        return;
      }
      const primary = actions[actions.length - 1]!;
      if (window.confirm(`${text}\n\nOK = ${primary.text ?? 'Continue'}`)) primary.onPress?.();
      else cancel?.onPress?.();
    }, 0);
  },
};
