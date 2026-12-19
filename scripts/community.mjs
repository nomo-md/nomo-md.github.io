const discordInvite = 'https://discord.gg/XbWaJDMkQ2';
const qqGroup = '144095237';
const qqInvite = 'https://qm.qq.com/q/ut2o5ld8IM';

export function communityLinks(english, current = false) {
  const path = english ? '/en/community/' : '/community/';
  const qq = { icon: 'qq', label: english ? 'QQ group' : 'QQ 群', href: qqInvite };
  const discord = { icon: 'discord', label: 'Discord', href: discordInvite };
  const links = english ? [discord, qq] : [qq, discord];
  const link = ({ icon, label, href }, compact) => {
    const title = compact ? ` aria-label="${label}" title="${label}"` : '';
    return `<a href="${href}" target="_blank" rel="noopener noreferrer"${title}><span aria-hidden="true" class="social-icon icon-${icon}"></span>${compact ? '' : label}</a>`;
  };
  return {
    COMMUNITY_MENU: `<details class="community-menu">
            <summary${current ? ' aria-current="page"' : ''}>${english ? 'Community' : '社区'}</summary>
            <div>
              <a href="${path}">${english ? 'Nomo community' : 'Nomo 社区'}</a>
              ${links.map(item => link(item, false)).join('\n              ')}
            </div>
          </details>`,
    COMMUNITY_SOCIALS: `<span class="social-links">${links.map(item => link(item, true)).join('')}</span>`,
    DISCORD_INVITE: discordInvite,
    QQ_GROUP: qqGroup,
    QQ_INVITE: qqInvite,
  };
}
