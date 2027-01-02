import { reactive, ref } from 'vue';
import { compact, decodeSafe, merge } from './model';
import { defaults, type Preferences } from './schema';

const key = 'userjs-elaina-popups-v1';
const currentUser = () => mw.config.get('wgUserName');
const currentStorageKey = () =>
    [mw.config.get('wgDBname'), key, currentUser() ?? 'anonymous'].join(':');
export const prefs = reactive({ ...defaults });
export const status = ref('');
export const saving = ref(false);
export const syncedVersion = ref(0);
let base = { ...defaults };
let onlineBound = false;
const persist = (value: Preferences) => {
    const user = currentUser();
    try {
        localStorage.setItem(currentStorageKey(), JSON.stringify({ base, local: value }));
        status.value = user ? '仅保存在此浏览器，尚未同步' : '保存在此浏览器';
    } catch {
        status.value = '无法保存，修改仅在本页生效';
    }
};
const remote = async () => {
    const user = currentUser();
    const api = new mw.Api();
    const response = await api.get({
        action: 'query',
        meta: 'userinfo',
        uiprop: 'options',
        assert: 'user',
        assertuser: user ?? undefined,
    });
    const options: unknown = response.query?.userinfo?.options;
    if (!options || typeof options !== 'object') {
        throw new Error('无法读取账号设置');
    }
    return decodeSafe(Reflect.get(options, key));
};
export const save = async (value: Preferences): Promise<void> => {
    if (saving.value) {
        return;
    }
    saving.value = true;
    Object.assign(prefs, value);
    persist(value);
    const user = currentUser();
    try {
        if (user) {
            const latest = await remote();
            const next = merge(base, value, latest);
            const data = compact(next);
            const api = new mw.Api();
            if (compact(latest) !== data) {
                await api.postWithToken('csrf', {
                    action: 'options',
                    optionname: key,
                    optionvalue: data,
                    assert: 'user',
                    assertuser: user,
                });
            }
            Object.assign(prefs, next);
            base = next;
            syncedVersion.value += 1;
            mw.user.options.set(key, data);
            status.value = '已同步到账号';
            try {
                localStorage.removeItem(currentStorageKey());
            } catch {
                status.value += '，本地副本清理失败';
            }
        }
    } catch {
        /* The local draft is retained for the next attempt. */
    } finally {
        saving.value = false;
    }
};
export const initSettings = (): void => {
    const user = currentUser();
    status.value = '';
    try {
        base = decodeSafe(user ? mw.user.options.get(key) : null);
        Object.assign(prefs, base);
        const raw = localStorage.getItem(currentStorageKey());
        if (raw) {
            const draft: unknown = JSON.parse(raw);
            if (!draft || typeof draft !== 'object' || !('local' in draft) || !('base' in draft)) {
                throw new Error('无效的本地设置');
            }
            base = decodeSafe(draft.base);
            Object.assign(prefs, decodeSafe(draft.local));
            if (user) {
                void save({ ...prefs });
            }
        }
    } catch {
        status.value = '读取设置失败，请检查配置';
    }
    if (user && !onlineBound) {
        onlineBound = true;
        window.addEventListener('online', () => {
            if (status.value.includes('尚未同步')) {
                void save({ ...prefs });
            }
        });
    }
};
