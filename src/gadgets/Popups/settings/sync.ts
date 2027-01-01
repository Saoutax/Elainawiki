import { reactive, ref } from 'vue';
import { compact, decode, merge } from './model';
import { defaults, type Preferences } from './schema';

const key = 'userjs-elaina-popups-v1';
const user = mw.config.get('wgUserName');
const storageKey = [mw.config.get('wgDBname'), key, user ?? 'anonymous'].join(':');
const api = new mw.Api();
export const prefs = reactive({ ...defaults });
export const status = ref('');
export const saving = ref(false);
let base = { ...defaults };
const persist = (value: Preferences) => {
    try {
        localStorage.setItem(storageKey, JSON.stringify({ base, local: value }));
        status.value = user ? '仅保存在此浏览器，尚未同步' : '保存在此浏览器';
    } catch {
        status.value = '无法保存，修改仅在本页生效';
    }
};
const remote = async () => {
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
    return decode(Reflect.get(options, key));
};
export const save = async (value: Preferences): Promise<void> => {
    if (saving.value) {
        return;
    }
    saving.value = true;
    Object.assign(prefs, value);
    persist(value);
    try {
        if (user) {
            const latest = await remote();
            const next = merge(base, value, latest);
            const data = compact(next);
            if (compact(latest) !== data) {
                await api.postWithToken('csrf', {
                    action: 'options',
                    optionname: key,
                    optionvalue: data,
                    assert: 'user',
                    assertuser: user ?? undefined,
                });
            }
            Object.assign(prefs, next);
            base = next;
            mw.user.options.set(key, data);
            status.value = '已同步到账号';
            try {
                localStorage.removeItem(storageKey);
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
    try {
        base = decode(user ? mw.user.options.get(key) : null);
        Object.assign(prefs, base);
        const raw = localStorage.getItem(storageKey);
        if (raw) {
            const draft: unknown = JSON.parse(raw);
            if (!draft || typeof draft !== 'object' || !('local' in draft) || !('base' in draft)) {
                throw new Error('无效的本地设置');
            }
            base = decode(draft.base);
            Object.assign(prefs, decode(draft.local));
            if (user) {
                void save({ ...prefs });
            }
        }
    } catch {
        status.value = '读取设置失败，请检查配置';
    }
    if (user) {
        window.addEventListener('online', () => {
            if (status.value.includes('尚未同步')) {
                void save({ ...prefs });
            }
        });
    }
};
