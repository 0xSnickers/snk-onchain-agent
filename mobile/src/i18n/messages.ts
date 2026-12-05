import type { AppLocale } from '@/core/i18n/locales';
import { baseMessages, mergeMessages } from '@/core/i18n/messages';
import { opsEn } from './opsEn';
import { opsZh } from './opsZh';
import { vaultEn } from './vaultEn';
import { vaultZh } from './vaultZh';
import { watchEn } from './watchEn';
import { watchZh } from './watchZh';

const extra = {
  'zh-CN': { ...vaultZh, ...opsZh, ...watchZh },
  'en-US': { ...vaultEn, ...opsEn, ...watchEn },
} satisfies Record<AppLocale, object>;

export const messages = {
  'zh-CN': mergeMessages(baseMessages['zh-CN'], extra['zh-CN']),
  'en-US': mergeMessages(baseMessages['en-US'], extra['en-US']),
};
