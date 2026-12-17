import type { Rule } from '../../core/types';
import { diag, mentions } from './util';

const DESTRUCTIVE = /delete|remove|pay|order|submit|cancel|transfer|删除|支付|下单|提交|取消|转账|退款/i;
const CONFIRM = /确认|confirm/i;

/** 破坏性/不可逆接口，SKILL.md 里应该写明"调用前需用户确认" */
export const destructiveWithoutConfirm: Rule = {
  id: 'safety/destructive-without-confirm',
  check: (s) =>
    s.interfaces
      .filter((i) => DESTRUCTIVE.test(`${i.name} ${i.description ?? ''}`))
      .filter((i) => {
        const lines = s.skillMdLines;
        return !lines.some(
          (line, idx) =>
            mentions(line, i.name) &&
            [lines[idx - 1], line, lines[idx + 1]].some((l) => l && CONFIRM.test(l)),
        );
      })
      .map((i) =>
        diag('safety/destructive-without-confirm', 'warn',
          `接口 ${i.name} 看起来是不可逆操作，但 SKILL.md 没有要求先确认`, s.skillMdFile,
          '在"业务约束"里写：调用 ' + i.name + ' 前必须得到用户明确确认'),
      ),
};
