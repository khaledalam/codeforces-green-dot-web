// Bridge to the iOS and Android shells. On the web and in the extension, isNative is false.
export const isNative = Boolean(globalThis.Capacitor?.isNativePlatform?.());
export const native = (plugin, method, options = {}) => Capacitor.nativePromise(plugin, method, options);

const REMIND_BEFORE = 30 * 60;

export async function allowReminders() {
  return (await native('LocalNotifications', 'requestPermissions')).display === 'granted';
}

/** Replace all scheduled reminders with ones for the given contests. */
export async function scheduleReminders(contests) {
  const { notifications } = await native('LocalNotifications', 'getPending');
  if (notifications.length) await native('LocalNotifications', 'cancel', { notifications: notifications.map(({ id }) => ({ id })) });
  const upcoming = contests.filter((c) => (c.start - REMIND_BEFORE) * 1000 > Date.now()).slice(0, 30);
  if (!upcoming.length) return;
  await native('LocalNotifications', 'schedule', {
    notifications: upcoming.map((c) => ({
      id: c.id, title: c.name, body: 'Starts in 30 minutes.',
      isExactNotification: false, // exact alarms would send Android users to a settings screen
      // Must be a Date: given a string, iOS ignores it and shows the reminder at once.
      schedule: { at: new Date((c.start - REMIND_BEFORE) * 1000), allowWhileIdle: true },
    })),
  });
}
