(()=>{const{VIEW_LABELS:je,WEEKDAY_LABELS:qe,state:i,els:h,isCategoryEnabled:ze,saveStoredPrefs:Oe,escapeHtml:l,formatParagraphsHtml:H,isSafeHttpUrl:R,getCategory:ue,getSoftToneClass:j,getTags:Y,getContentType:q,buildShortLead:G,formatTime:C,formatFullEditionDate:Z,getTaipeiTodayYYMMDD:se,getResetAnchorInfo:Ue,normalizeSources:V,normalizeStructuredPerspectives:me,parseTopicPerspectives:We,getDigestLink:ge,getRelatedNewsLinks:Ye,findGeneratedEdition:Ge,getFilteredArticles:fe,getLongTermTopics:he,getTimelineNodes:ye,getFilteredEmergencyAlerts:ve,getIntroFocusItems:be,normalizeSafeArticleFile:$e,getSiteConfig:z,getSiteBrand:J,getSiteTimezone:K,getCoreRssPublishers:we,resolvePublisherInfo:Q,resolvePublisherDisplayName:Se}=window.TonerApp,ke=1024,Ze=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],Ve=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let L=null,B=null,N=null,O=null;const ie=new Set,re=new Set;function Je(){B&&(B.disconnect(),B=null),N&&(N.disconnect(),N=null)}function oe(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(B=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(B&&(B.disconnect(),B=null),Ke())},{rootMargin:"420px 0px",threshold:0}),B.observe(e))}function Ke(){if(i.view==="live"){const e=fe(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),F())});return}if(i.view==="topics"){const e=he(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,F());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=ye(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(a=>a.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(a=>{a>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),F())})}}function xe(e,t){if(!e||!t||ie.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;ie.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function Ae(e,t){if(!e||!t||re.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;re.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function D(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof j=="function"?j(n):"tone-0",t].filter(Boolean).join(" ")}">${l(n)}</span>`:""}function ae(e){return e.length?`<div class="tag-row">${e.map(t=>D(`#${t}`,"tag-chip")).join("")}</div>`:""}function Ce(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!h.navInner)return;L||(L=h.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),L.className="pub-tab-indicator",L.setAttribute("aria-hidden","true"),L.parentElement||h.navInner.appendChild(L));const n=h.viewButtons.find(o=>o.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),a=Math.max(16,Math.round(n.offsetWidth-20));if(t){L.classList.add("is-repositioning"),L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${s}px`),L.offsetWidth,L.classList.remove("is-repositioning");return}L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${s}px`)}function Qe(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of h.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),a=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",a?"true":"false")}Oe({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&F()}function le(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function Xe(){const e=i.view==="about",t=le();for(const n of h.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");h.catAllButton&&(h.catAllButton.setAttribute("aria-pressed",t?"true":"false"),h.catAllButton.classList.toggle("is-active",t));for(const n of h.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),a=!t&&ze(s);n.setAttribute("aria-pressed",a?"true":"false"),n.classList.toggle("is-active",a)}h.categoryBar&&(h.categoryBar.hidden=e),h.controlsWrap&&(h.controlsWrap.hidden=e),h.zoomBar&&(h.zoomBar.hidden=i.view!=="timeline");for(const n of h.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ce)}function et(e,t){if(!R(e))return"";const s=`\u8A2A\u554F${(typeof Se=="function"?Se(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${l(e)}" target="_blank" rel="noopener noreferrer">${l(s)}</a>`}function ce(e){const t=R(e.url)?e.url:"",n=typeof Q=="function"?Q({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",a=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),o=n?.id||e.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof j=="function"?j(o):"tone-0"}" title="${l(s)}">${l(s)}</span>
      <span class="related-report-title">${l(a)}</span>
    `;return t?`
        <a class="related-report-item" href="${l(t)}" target="_blank" rel="noopener noreferrer" title="${l(`${s}\uFF1A${a}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${l(`${s}\uFF1A${a}`)}">
        ${r}
      </div>
    `}function tt(e){return!e||!e.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(e.fp)}" data-open-edition-fp="${l(e.fp)}" title="${l(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${l(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function nt(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(p=>String(p?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),a=String(e.article_file||n?.article_file||"").trim(),o=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(a)&&!a.includes("..")?a:"",c=e.published_at?C(e.published_at):"",r=c?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${c}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(t)}" data-open-edition-fp="${l(t)}"${o?` data-open-edition-file="${l(o)}"`:""} title="${l(s)}">
          <span class="topic-edition-badge">${l(r)}</span>
          <span class="topic-edition-title">${l(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Te(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(o=>{if(!o||typeof o!="object")return!1;const c=String(o.note||o.update_note||"").trim();return c?!n.includes(c):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(o=>{const c=String(o.note||o.update_note||"").trim(),r=o.updated_at?C(o.updated_at):"",p=r?`\u5F8C\u7E8C\u9032\u5C55\u30FB${r}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${l(p)}</span></div>
            <div class="topic-perspective-content">${H(c,"topic-para")||`<p class="topic-para">${l(c)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function U(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function st(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Me(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),a=document.getElementById("metric-monthly-tokens"),o=document.getElementById("metric-monthly-note"),c=st();if(!e&&!c)return;const r=i.systemStatus,p=Ue(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(e)if(!r)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${p.resetLabel}`),a&&(a.textContent="0 tokens"),o&&(o.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${p.resetLabel}`);else{const u=r.latest_edition||{},f=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(k=>k&&q(k)==="edition").length,m=Date.now()-864e5;let g=0,v=0;for(const k of i.articles||[]){if(!k)continue;const M=new Date(k.published_at||"").getTime();(!Number.isFinite(M)||M>=m)&&(q(k)==="edition"?g+=1:v+=1)}const y=Array.isArray(r.recent_editions)?r.recent_editions:[],w=k=>String(k?.cycle_date||k?.date||"").trim(),$=w(r.latest_edition),d=y.filter(k=>k&&w(k)===p.cycleYYMMDD),b=d.reduce((k,M)=>k+Number(M.total_tokens||0),0),S=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[p.cycleYYMMDD]:void 0,x=S!==void 0&&Number.isFinite(Number(S))?Math.max(Number(S),b):d.length?b:$&&$!==p.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),A=y.filter(k=>k&&w(k).startsWith(`${p.cycleYM}/`)),T=A.reduce((k,M)=>k+Number(M.total_tokens||0),0),E=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[p.cycleYM]:void 0,I=E!==void 0&&Number.isFinite(Number(E))?Math.max(Number(E),T):A.length?T:$&&!$.startsWith(`${p.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(e.textContent=`${f} \u7BC7`,t&&(t.textContent=`${g} / ${v}`),n&&(n.textContent=`${Number(x||0).toLocaleString()} tokens`),s){const k=r.updated_at||u.generated_at;s.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09\xB7 ${C(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09`}a&&(a.textContent=`${Number(I||0).toLocaleString()} tokens`),o&&(o.textContent=`\u672C\u6708\u7528\u91CF\uFF08${p.cycleYM} \xB7 ${p.resetLabel}\uFF09`)}if(c){const u=r?.storage||{},m=String(u.mode||"").trim().toLowerCase()==="local_json",g=i.githubMeta,v=Number(u.quota_mb??u.total_mb??r?.repo_quota_mb??ke),y=Number.isFinite(v)&&v>0?v:ke,w=g&&typeof g.usedMb=="number"&&Number.isFinite(g.usedMb)?g.usedMb:Number(u.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite(w)&&w>=0){const T=Math.min(y,w),E=Math.max(0,y-T),I=Math.min(100,Math.max(0,T/y*100));c.sourceEl.textContent=g?.fullName?`GitHub \xB7 ${g.fullName}`:m?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${U(T)}\uFF08${I.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${U(E)}\uFF08\u57FA\u6E96 ${U(y)}\uFF09`,c.fillEl.style.width=`${I.toFixed(1)}%`,c.trackEl.setAttribute("aria-valuenow",I.toFixed(1))}else c.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:m?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",c.figuresEl.textContent=m?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${U(y)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${U(y)}\uFF09`,c.fillEl.style.width="0%",c.trackEl.setAttribute("aria-valuenow","0");const $=r?.updated_at||r?.latest_edition?.generated_at||g?.pushedAt||g?.updatedAt,d=$?C($):"\u2014",b=r?.last_github_sync_at||g?.pushedAt||"",S=b?C(b):"\u5F85\u6BCF\u65E5\u540C\u6B65",x=String(u.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),A=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();m||!i.githubRepo&&!g&&!r?.last_github_sync_at?c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${d} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${x}`:c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${d} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${x} \xB7 \u914D\u984D\uFF1A${A}`}}function wt(e,t){const n=l(e?.label||t),s=Array.isArray(e?.points)?e.points.map(o=>String(o||"").trim()).filter(Boolean):[],a=s.length?`<ul>${s.map(o=>`<li>${H(o,"side-point-para")||l(o)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${a}</div>`}function it(){return`
      <div class="story-expanded-body" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5B8C\u6574\u5831\u5C0E\u5167\u5BB9">
        <div class="story-expanded-skeleton">
          <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
          <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
          <div class="perspectives-grid skeleton-perspectives-grid">
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
            </div>
            <div class="side-box skeleton-side-box">
              <span class="skeleton-line skeleton-line--sm skeleton-w-35 skeleton-gap-lg"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-90 skeleton-gap-sm"></span>
              <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
            </div>
          </div>
        </div>
      </div>
    `}function rt(e,t=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let s=V(e);const a=ge(e);if(n&&!n.isPrimarySource&&a&&R(a.url)){const d=a.url.replace(/\/+$/,"").toLowerCase();s.some(S=>String(S.url||"").replace(/\/+$/,"").toLowerCase()===d)||(s=[{publisherId:a.publisherId||"",source:a.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:a.url},...s])}const o=me(e.perspectives),c=Ee(o,"\u89C0\u9EDE\u6574\u7406"),r=s.length?`<div class="related-report-list">${s.map(d=>ce(d)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',p=Y(e),u=ae(p),f=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,m=`
      <div class="story-tag-actions-row">
        ${u}
        <div class="story-inline-actions">
          ${f}
          ${t}
        </div>
      </div>
    `,g=nt(e.previous_edition),v=H(e.background,"story-paragraph"),y=Te(e.updates,e.background),w=H(e.notice,"notice-paragraph"),$=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"";return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${m}
        ${g}
        ${v?`<div class="story-background">${v}</div>`:""}
        ${y}
        ${c}
        ${w?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${w}</aside>`:""}
        ${$}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${r}
        </section>
      </div>
    `}function ot(){if(!h.storyList)return;const e=typeof J=="function"?J():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:Ze,n=Array.isArray(e.credits)&&e.credits.length?e.credits:Ve,s=t.map((r,p)=>`<span class="pipeline-step">${l(r)}</span>${p<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),a=n.map(r=>r.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${l(r.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${l(r.name)}</strong>
              <span class="about-item-sub">${l(r.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${l(r.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${l(r.name)}</strong>
            <span class="about-item-sub">${l(r.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),o=typeof we=="function"?we():[],c=o.length?o.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${l(r.url)}" target="_blank" rel="noopener noreferrer" title="${l(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?D(r.tag,"badge"):""}
            <strong class="about-item-title">${l(r.name)}</strong>
          </div>
          <span class="about-item-url">${l(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';h.storyList.innerHTML=`
      <div class="about-stack">
        <section class="panel-card about-section">
          <h3 class="panel-title">\u7406\u5FF5\u8207\u539F\u5247</h3>
          <div class="about-principles-grid">
            <div class="about-principle-item">
              <strong class="about-principle-name">\u64DA\u4E8B\u76F4\u66F8</strong>
              <p class="about-principle-desc">\u6452\u9664\u6D6E\u8A87\u717D\u60C5\u8207\u60C5\u7DD2\u6E32\u67D3\uFF0C\u5E73\u5BE6\u8A18\u8F09\u4E8B\u5BE6\u672C\u672B\u8207\u516C\u5171\u8108\u7D61\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u517C\u807D\u5247\u660E</strong>
              <p class="about-principle-desc">\u5E73\u6B0A\u4E26\u9673\u591A\u5143\u7ACB\u5834\u8207\u5404\u65B9\u8AD6\u8FF0\uFF0C\u4E0D\u9810\u8A2D\u7D50\u8AD6\uFF0C\u7531\u8B80\u8005\u81EA\u70BA\u88C1\u65B7\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u5FAA\u8DE1\u6EAF\u6E90</strong>
              <p class="about-principle-desc">\u56B4\u683C\u6A19\u8A3B\u767C\u5E03\u6642\u6233\u8207\u539F\u59CB\u51FA\u8655\uFF0C\u78BA\u4FDD\u5831\u5C0E\u884C\u6587\u7686\u6709\u8DE1\u53EF\u5FAA\u3001\u5B58\u6848\u7559\u75D5\u3002</p>
            </div>
            <div class="about-principle-item">
              <strong class="about-principle-name">\u7121\u504F\u81EA\u52D5\u5F59\u7DE8</strong>
              <p class="about-principle-desc">\u7121\u4EBA\u904B\u4F5C\u3001\u6C92\u6709\u7BA1\u7406\u54E1\u4E3B\u89C0\u50BE\u5411\u7684\u5F59\u6574\u5831\u5C0E\uFF0C\u7D14\u7CB9\u4F9D\u53EF\u6EAF\u6E90\u65B0\u805E\u4E8B\u5BE6\u9032\u884C\u81EA\u52D5\u5316\u6574\u7406\u3002</p>
            </div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">\u6280\u8853\u6D41\u7A0B</h3>
          <div class="pipeline-flow" role="list" aria-label="\u6280\u8853\u6D41\u7A0B">${s}</div>
        </section>

        <section class="panel-card about-section system-status-section" aria-labelledby="status-title">
          <h3 id="status-title" class="panel-title">\u5831\u793E\u5370\u52D9\u8207\u5132\u5B58\u5EAB\u8A08\u91CF</h3>
          <div class="dashboard" aria-live="polite">
            <div class="metric">
              <span>\u8F09\u9304\u7BC7\u76EE</span>
              <strong id="metric-articles">\u2014</strong>
              <span id="metric-articles-note" class="status-note">\u591A\u6E90\u5F59\u6574\u7D2F\u7A4D</span>
            </div>
            <div class="metric">
              <span>\u9AD4\u4F8B\u5206\u4F48</span>
              <strong id="metric-modes">\u2014</strong>
              <span id="metric-modes-note" class="status-note">\u8FD1 24 \u5C0F\u6642\uFF08\u591A\u6E90\u5F59\u6574 / \u9078\u8B80\uFF09</span>
            </div>
            <div class="metric">
              <span>\u672C\u65E5\u8017\u7528\u5B57\u5143\u91CF</span>
              <strong id="metric-tokens">\u2014</strong>
              <span id="metric-updated" class="status-note"></span>
            </div>
            <div class="metric">
              <span>\u672C\u6708\u8A08\u91CF</span>
              <strong id="metric-monthly-tokens">\u2014</strong>
              <span id="metric-monthly-note" class="status-note">\u7576\u6708\u7D2F\u7A4D</span>
            </div>
          </div>
          <div id="standalone-storage-card" class="storage-metric-card" aria-label="\u5132\u5B58\u5EAB\u5BB9\u91CF">
            <div class="metric-head">
              <span class="storage-card-label">\u5132\u5B58\u5EAB\u5BB9\u91CF</span>
              <span class="storage-card-source" id="storage-card-source">GitHub</span>
            </div>
            <div class="storage-card-figures" id="storage-card-figures">\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014</div>
            <div class="repo-storage-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="storage-card-track">
              <div class="repo-storage-fill" id="storage-card-fill"></div>
            </div>
            <div class="repo-storage-meta" id="storage-card-meta">\u6700\u8FD1\u66F4\u65B0\uFF1A\u2014 \xB7 \u4FDD\u7559\uFF1A\u6EFE\u52D5\u6B78\u6A94 \xB7 \u914D\u984D\uFF1A\u6B63\u5E38</div>
          </div>
        </section>

        <section class="panel-card about-section">
          <h3 class="panel-title">\u611F\u8B1D\u8207\u5DE5\u5177</h3>
          <div class="about-cards-list">${a}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${c}</div>
        </section>
      </div>
    `,Me()}function at(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const f=i.editionDateYYMMDD||se();return{key:f,label:f,level:"day"}}const s=typeof K=="function"?K():"Asia/Taipei",a=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(a.formatToParts(n).map(f=>[f.type,f.value])),c=Number(o.year),r=Number(o.month),p=Number(o.day),u=qe[new Date(Date.UTC(c,r-1,p)).getUTCDay()]||"";if(t==="year")return{key:`${c}`,label:`${c} \u5E74`,level:"year"};if(t==="month")return{key:`${c}-${r}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const f=Math.ceil((p+new Date(Date.UTC(c,r-1,1)).getUTCDay())/7);return{key:`${c}-${r}-W${f}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${f} \u9031`,level:"week"}}return{key:`${c}-${r}-${p}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(p).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function lt(){if(!h.storyList)return;if(!i.feedsLoaded){h.storyList.innerHTML=X(5);return}const e=ye();if(!e.length){h.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',h.zoomHint&&(h.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(y=>y.weight>=n):e,a=!1;if(!s.length){const y=Math.max(...e.map($=>$.weight)),w=new Set([...e].sort(($,d)=>d.weight-$.weight).slice(0,Math.min(3,t)).filter($=>$.weight>=y*.85).map($=>$.id));s=e.filter($=>w.has($.id)),a=!0}if(h.zoomHint){const y=t-s.length;n===0?h.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:a?h.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:h.zoomHint.textContent=y>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const o=s.length,c=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,c),p=o>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,u=e[t-1],f=typeof K=="function"?K():"Asia/Taipei",m=u?.timestamp?Z(new Intl.DateTimeFormat("en-CA",{timeZone:f,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(u.timestamp)).replace(/-/g,"/")):Z(i.editionDateYYMMDD||se());let g="";const v=r.map(y=>{const w=at(y.timestamp,i.timelineZoom),$=w.key!==g?(g=w.key,`<div class="chronicle-stamp chronicle-stamp--${w.level}" role="heading" aria-level="3">${l(w.label)}</div>`):"",d=[`chronicle-item--tier-${y.tier}`,y.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",y.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),b=[];y.inTopic&&b.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),y.isNewStage?b.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):y.updateCount>0&&b.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),y.outletCount>=3&&b.push(`<span class="chronicle-cue">${y.outletCount}\u6E90</span>`);const S=y.inTopic&&y.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${y.topicTitle}\uFF08\u6B0A\u91CD ${y.weight}\uFF09`:`${y.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${y.weight}\uFF09`;return`
          ${$}
          <div class="chronicle-item ${d}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${l(C(y.timestamp))}</span>
              ${D(y.category,"chronicle-cat-pill")}
              ${b.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${l(y.id)}" title="${l(S)}">${l(y.title)}</button>
          </div>
        `}).join("");h.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${v}
        ${p?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${l(m)}</div>
      </div>
    `,oe()}function ct(e){const t=V(e);if(t.length)return t;const n=Array.isArray(e.recent_titles)?e.recent_titles.map(o=>String(o||"").trim()).filter(Boolean):[],s=Array.isArray(e.sources)?e.sources.map(o=>String(o||"").trim()).filter(Boolean):[],a=Array.isArray(e.publisher_ids)?e.publisher_ids.map(o=>String(o||"").trim()).filter(Boolean):[];return n.map((o,c)=>{const r=a[c]||s[c]||s[0]||"",p=typeof Q=="function"?Q(r,"",o):{id:"",displayName:r||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:p.id||a[c]||"",source:p.displayName||r||"\u5A92\u9AD4\u4F86\u6E90",title:o,url:"",publishedAt:""}})}function Ee(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${l(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),a=Array.isArray(n?.points)?n.points.map(p=>String(p||"").trim()).filter(Boolean):[],o=s&&typeof j=="function"?j(s):"tone-0",c=s?`<div class="topic-perspective-actor"><span class="soft-pill ${o}">${l(s)}</span></div>`:"",r=a.length?a.map(p=>`<p class="topic-para">${l(p)}</p>`).join(""):"";return!c&&!r?"":`
                <div class="topic-perspective-row">
                  ${c}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function dt(e){const t=H(e,"topic-para");return t?t.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function pt(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>{const n=dt(t);return n?`<div class="topic-reflection-item">${n}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function ut(){if(!h.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){h.storyList.innerHTML=X(4);return}const e=he();if(!e.length){const r=!le();h.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=e.findIndex((p,u)=>String(p.id||`topic-${u}`)===i.expandedTopicId);r>=t&&(t=r+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,a=n.map((r,p)=>{const u=String(r.id||`topic-${p}`),f=Number(r.report_count??r.hit_count??1),m=i.expandedTopicId===u,g=C(r.updated_at||r.created_at),v=`<time class="story-time">${l(g)}</time><span class="story-gradient-tag">${f} \u5247</span>`,y=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,u,"\u8B70\u984C",v):"";return`
          <button
            type="button"
            class="poker-topic-card ${m?"is-selected":""}"
            data-toggle-topic="${l(u)}"
            aria-expanded="${m?"true":"false"}"
          >
            ${y}
          </button>
        `}).join(""),o=e.find((r,p)=>String(r.id||`topic-${p}`)===i.expandedTopicId);let c="";if(o){const r=Y(o),p=o.issue_title||o.title||"\u672A\u547D\u540D\u8B70\u984C",u=o.summary||o.context||o.latest_observation||"",f=Number(o.report_count??o.hit_count??1),m=Ge(o),g=ct(o),v=m?.fp&&(i.detailCache.get(m.fp)||(i.articles||[]).find(k=>String(k?.fp||"")===m.fp))||null,y=o.perspectives??o.stances??o.viewpoints??null,w=We(y),$=v?.perspectives?me(v.perspectives):[],d=[],b=new Map;for(const k of[...w,...$]){const M=String(k?.actor||"").trim(),W=Array.isArray(k?.points)?k.points.map(_=>String(_||"").trim()).filter(Boolean):[];if(!(!M&&!W.length))if(M&&b.has(M)){const _=b.get(M);for(const ne of W)_.points.includes(ne)||_.points.push(ne)}else{const _={actor:M,points:[...new Set(W)]};d.push(_),M&&b.set(M,_)}}const S=String(v?.background||"").trim(),x=S?H(S,"story-paragraph"):"",A=v?.updates?Te(v.updates,S):"",T=Array.isArray(o.reflection)?o.reflection:[],E=g.length?`<div class="related-report-list">${g.map(k=>ce(k)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',I=ee(o.updated_at||o.created_at);c=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${l(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${f} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${I?` datetime="${l(I)}"`:""} itemprop="datePublished">${l(C(o.updated_at||o.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${l(p)}</h1>
          ${ae(r)}
          ${u?`<div class="story-background" itemprop="articleBody">${H(u,"story-paragraph")}</div>`:""}
          ${tt(m)}
          <div class="story-expanded-body topic-expanded-body">
            ${x?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${x}</div>${A}</section>`:""}
            ${Ee(d,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${pt(T)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${g.length}\uFF09</span>
              ${E}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${l(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return h.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${a}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${c}
    `,n}function mt(e,t=[]){const n=[...Array.isArray(t)?t:[],...Ye(e)];if(!n.length)return"";const s=new Set,a=[];for(const c of n){const r=String(c.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),a.push(c))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${a.slice(0,4).map(c=>ce({publisherId:c.publisherId||c.publisher_id||"",source:c.source||"\u76F8\u95DC\u5A92\u9AD4",title:c.title,url:c.url})).join("")}</div>`}function X(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function gt(e,t){const n=ue(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",a=C(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${l(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${l(t)}">
          ${D(n,"digest-cat-pill")}
          <span class="digest-row-title">${l(s)}</span>
          ${a?`<time class="digest-row-time story-time">${l(a)}</time>`:""}
        </button>
      </div>
    `}function Le(e,t,{expanded:n=!1}={}){const s=typeof $e=="function"?$e(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${l(t)}"
        ${s?`data-share-file="${l(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${l(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function ee(e){const t=String(e||"").trim();if(!t)return"";const n=new Date(t);return Number.isNaN(n.getTime())?"":n.toISOString()}function ft(e,t){const n=ue(e),s=V(e).length,a=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",o=G(e.background),c=C(e.published_at),r=ee(e.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${l(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${l(t)}">
          <div class="edition-card-meta">
            ${D(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${c?`<time class="edition-card-time story-time"${r?` datetime="${l(r)}"`:""}>${l(c)}</time>`:""}
          </div>
          <span class="edition-card-title">${l(a)}</span>
          ${o?`<span class="edition-card-lead">${l(o)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${Le(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${l(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function de(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function pe(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>de(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&de(t)},{once:!0}),t.complete&&t.naturalWidth===0&&de(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Ie(e,t,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${l(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${l(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u9000\u51FA\u95B1\u8B80</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${l(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function _e(e,t,n="",s=""){const a=q(e),o=window.TonerApp?.renderCoverSlotHtml,c=window.TonerApp?.renderExternalRelatedMediaHtml,r=Le(e,t,{expanded:!0});if(a==="digest"){const S=e.background||e.digest||e.summary||"",x=ge(e),A=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,T=typeof c=="function"?c(e):"",E=H(S,"story-paragraph"),I=ae(Y(e)),k=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,M=`
        <div class="story-tag-actions-row">
          ${I}
          <div class="story-inline-actions">
            ${k}
            ${r}
          </div>
        </div>
      `,W=C(e.published_at),_=ee(e.published_at),ne=`<time class="story-time"${_?` datetime="${l(_)}"`:""} itemprop="datePublished">${l(W)}</time>`,bt=typeof o=="function"?o(e,t,"\u9078\u8B80",ne,{headingTag:"h1",itemprop:"headline"}):"",De=[];A&&!A.isPrimarySource&&x&&R(x.url)&&De.push({publisherId:x.publisherId||"",source:x.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:x.url});const Fe=mt(e,De),Re=!T&&x&&R(x.url),$t=Y(e).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${l(t)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${bt}
          <div class="story-tag-actions-row${$t?"":" is-tags-empty"}">
            ${I}
            <div class="story-inline-actions">
              ${k}
              ${r}
            </div>
          </div>
          ${E?`<div class="story-background story-digest-body" itemprop="articleBody">${E}</div>`:""}
          ${Re||T||Fe?`
            <div class="story-footer--digest">
              ${Re?et(x.url,x.publisher):""}
              ${T}
              ${Fe}
            </div>
          `:""}
          ${Ie(t,n,s,r)}
        </article>
      `}const p=i.detailLoadingFp===t&&!i.detailCache.has(t),u=i.detailCache.has(t)?i.detailCache.get(t):e,f=!!i.editionDetailExpanded,m=V(u).length,g=G(u.background),v=C(u.published_at),y=ee(u.published_at),w=`<time class="story-time"${y?` datetime="${l(y)}"`:""} itemprop="datePublished">${l(v)}</time><span class="story-source-count">${m} \u5247\u4F86\u6E90</span>`,$=typeof o=="function"?o(u,t,"",w,{headingTag:"h1",itemprop:"headline"}):"";let d="";p?d=`
        ${g?`<p class="story-lead" itemprop="articleBody">${l(g)}</p>`:""}
        ${it()}
      `:f?d=rt(u,r):g&&(d=`<p class="story-lead" itemprop="articleBody">${l(g)}</p>`);const b=i.highlightedFp===t;return`
      <article class="story-card list-active-card ${f&&!p?"is-expanded":""} ${b?"is-share-target":""} is-hydrating-in" data-fp="${l(t)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${$}
        ${d}
        ${Ie(t,n,s,r)}
      </article>
    `}function P(e,t,n,s){let a=document.querySelector(e);!a&&s&&(a=document.createElement("meta"),a.setAttribute(t,n),document.head.appendChild(a)),a&&a.setAttribute("content",String(s||""))}function ht(){const e=typeof J=="function"?J():i.siteConfig?.brand||{},t=String(e?.name||"Public News Excerpt Reader").trim(),n=String(e?.description||"").trim();let s="",a="",o=!1;if(i.view==="live"&&i.activeItemFp){const u=i.activeItemFp,f=i.detailCache.get(u)||(i.articles||[]).find((m,g)=>String(m?.fp||`item-${g}`)===u)||null;f&&f.title&&(s=String(f.title).trim(),a=G(f.background||f.digest||f.summary||"")||n,o=!0)}else if(i.view==="topics"&&i.expandedTopicId){const u=(i.topics||[]).find((f,m)=>String(f?.id||`topic-${m}`)===i.expandedTopicId);u&&(s=String(u.issue_title||u.title||"").trim(),a=G(u.summary||u.context||u.latest_observation||"")||n,o=!!s)}const c=h.introDashboard||document.getElementById("intro-dashboard"),r=h.introWeatherBlock||document.getElementById("intro-weather-block"),p=h.introEmergencyBlock||document.getElementById("intro-emergency-block");r&&r.setAttribute("role","complementary"),p&&p.setAttribute("role","complementary"),o&&s?(document.title=`${s}\uFF5C${t}`,document.documentElement.setAttribute("data-reader-article","true"),c&&c.setAttribute("role","complementary"),P('meta[property="og:type"]',"property","og:type","article"),P('meta[property="og:title"]',"property","og:title",s),a&&(P('meta[property="og:description"]',"property","og:description",a),P('meta[name="description"]',"name","description",a))):(document.title=t,document.documentElement.removeAttribute("data-reader-article"),c&&c.removeAttribute("role"),P('meta[property="og:type"]',"property","og:type","website"),P('meta[property="og:title"]',"property","og:title",t),n&&(P('meta[property="og:description"]',"property","og:description",n),P('meta[name="description"]',"name","description",n)))}function F(){if(!h.storyList)return;if(Je(),ht(),h.editionHeading&&(h.editionHeading.textContent=je[i.view]||"\u65B0\u805E"),h.editionDate&&(h.editionDate.textContent=i.editionDateYYMMDD?Z(i.editionDateYYMMDD):Z(se())),i.view==="about")return ot();if(i.view==="timeline")return lt();if(i.view==="topics"){const m=ut()||[];pe(h.storyList),oe();const g=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof g=="function"&&m.length){const v=new Map;m.forEach(($,d)=>{v.set(String($.id||`topic-${d}`),$)});const y=$=>{const d=$?.getAttribute("data-toggle-topic")||"",b=v.get(d);!b||$.dataset.coverRequested==="1"||($.dataset.coverRequested="1",g(b,d).then(S=>{if(!S||Array.isArray(S)&&!S.length||i.view!=="topics")return;const x=$.querySelector(".story-gradient-cover");x&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(x,S,"",{isHero:!1})}))},w=[...h.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){N=new IntersectionObserver(($,d)=>{for(const b of $)b.isIntersecting&&(d.unobserve(b.target),y(b.target))},{rootMargin:"260px 0px",threshold:0});for(const $ of w)N.observe($)}else w.slice(0,8).forEach(y)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){h.storyList.innerHTML=X(6);return}const e=fe();if(!e.length){const m=!le();h.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${m?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const m=e.findIndex((g,v)=>String(g.fp||`item-${v}`)===t);m>=n&&(n=m+6,i.visibleStoryCount=n)}const s=e.slice(0,n),a=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,o=document.body.classList.contains("is-focus-reading-mode"),c=[];let r=[];const p=()=>{r.length&&(c.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${r.join("")}</div>`),r=[])},u=new Map;if(o&&t){const m=e.findIndex((g,v)=>String(g.fp||`item-${v}`)===t);if(m>=0){const g=e[m];u.set(t,g);const v=m>0?e[m-1]:null,y=m<e.length-1?e[m+1]:null,w=v?String(v.fp||`item-${m-1}`):"",$=y?String(y.fp||`item-${m+1}`):"";c.push(_e(g,t,w,$))}else c.push(X(1))}else s.forEach((m,g)=>{const v=String(m.fp||`item-${g}`);if(u.set(v,m),i.activeItemFp===v){p();const y=g>0?e[g-1]:null,w=g<e.length-1?e[g+1]:null,$=y?String(y.fp||`item-${g-1}`):"",d=w?String(w.fp||`item-${g+1}`):"";c.push(_e(m,v,$,d));return}q(m)==="edition"?(p(),c.push(ft(m,v))):r.push(gt(m,v))}),p(),a&&c.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');h.storyList.innerHTML=c.join(""),pe(h.storyList),oe();const f=[...h.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&f.length){N=new IntersectionObserver((g,v)=>{for(const y of g){if(!y.isIntersecting)continue;v.unobserve(y.target);const w=y.target.getAttribute("data-fp")||"",$=u.get(w);$&&(q($)==="edition"?xe($,w):Ae($,w))}},{rootMargin:"160px 0px",threshold:0});let m=0;for(const g of f){const v=g.getAttribute("data-fp")||"";v&&(g.classList.contains("edition-preview-card")?ie.has(v)||N.observe(g):m<16&&!re.has(v)&&(m+=1,N.observe(g)))}}if(t){const m=e.findIndex((d,b)=>String(d.fp||`item-${b}`)===t),g=m>=0?e[m]:null,v=g&&i.detailCache.has(t)?i.detailCache.get(t):g,y=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;v&&typeof y=="function"&&y(v,t).then(d=>{if(!d||Array.isArray(d)&&!d.length||i.activeItemFp!==t)return;const S=h.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,d,"",{isHero:!0})});const w=m>0?e[m-1]:null,$=m>=0&&m<e.length-1?e[m+1]:null;for(const[d,b]of[[$,m+1],[w,m-1]]){if(!d)continue;const S=String(d.fp||`item-${b}`);q(d)==="edition"?xe(d,S):Ae(d,S)}}}function yt(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function te(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function He(){const e=h.introEmergencyBlock,t=h.introEmergencyList,n=h.introEmergencyMeta,s=h.introEmergencyToggle,a=h.introEmergencyControls,o=h.introEmergencyCats,c=h.introEmergencyExpiredToggle;if(!e||!t)return;const r=(typeof z=="function"?z():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){e.hidden=!0;return}e.hidden=!1;const p=String(r.source_name||"").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),te(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const u=i.introEmergencyError;if(u){e.classList.remove("is-collapsed","is-clickable"),te(e);const d=u.timestamp?C(u.timestamp):"";n&&(n.textContent=d?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${d}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${l(u.message||`${p||"\u793A\u8B66"} ${u.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${l(`[ERROR LOG] ${u.timestamp||""}
URL: ${u.url||""}
Detail: ${u.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const f=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],m=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],g=f.filter(d=>d.isExpired).length;if(!i.introEmergencyExpanded){const d=f.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",d),d?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):te(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),a&&(a.hidden=!0),!m.length){n&&(n.textContent=g>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${g} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const b=m.length,x=((Number(i.introEmergencyTickerIdx)||0)%b+b)%b;i.introEmergencyTickerIdx=x;const A=m[x],T=A.summary||A.title||"";n&&(n.textContent=b>1?`\u751F\u6548\u4E2D ${b} \u5247 \xB7 ${x+1}/${b} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${b>1?"is-flipping":""}" data-ticker-index="${x}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${l(A.category)}</span>
            <p class="intro-emergency-ticker-summary">${l(T)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),te(e);const v=i.introEmergencyShowExpired?f:m,y=[];for(const d of v){const b=String(d?.category||"").trim();b&&!y.includes(b)&&y.push(b)}i.introEmergencyCategory!=="all"&&!y.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const w=typeof ve=="function"?ve():m,$=i.introEmergencyUpdatedAt?C(i.introEmergencyUpdatedAt):"";if(n){const d=p?`${p} `:"",b=m.length?`${d}\u751F\u6548\u4E2D ${m.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=$?`${b} \xB7 \u66F4\u65B0 ${$}`:b}if(a){const d=f.length>0;if(a.hidden=!d,d){if(o){const b=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...y.map(S=>({value:S,label:`${S}\uFF08${v.filter(x=>x.category===S).length}\uFF09`}))];o.innerHTML=b.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${l(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${l(S.label)}</button>`).join("")}c&&(c.hidden=g===0,c.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),c.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${g}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!w.length){const d=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let b="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";d&&v.length>0?b="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&g>0&&(b=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${g} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${l(b)}</div>`;return}t.innerHTML=w.map(d=>{const b=d.updatedAt?`\u66F4\u65B0 ${C(d.updatedAt)}`:"",S=[d.author||d.source,b].filter(Boolean),x=d.effectiveStr||d.effective||"",A=d.expiresStr||d.expires||"",T=x&&A?`${x} \uFF5E ${A}`:x?`${x} \u8D77`:A?`\u81F3 ${A}`:"",E=d.cap_url||d.url||"",k=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(E)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",M=E&&R(E)?`<a class="intro-emergency-link" href="${l(E)}" target="_blank" rel="noopener noreferrer">${k}</a>`:"";return`
          <div class="intro-emergency-item ${d.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${l(d.category)}</span>
              ${d.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${l(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${l(d.title)}</h3>
            ${T?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${l(T)}</p>`:""}
            ${d.summary?`<p class="intro-emergency-summary">${l(d.summary)}</p>`:""}
            ${M}
          </div>
        `}).join("")}function Be(){const e=h.introWeatherBlock||document.getElementById("intro-weather-block"),t=h.introWeatherGrid,n=h.introWeatherMeta,s=h.introWeatherNote;if(!t)return;const a=(typeof z=="function"?z():i.siteConfig)?.frontend?.weather||{},o=Array.isArray(a.locations)&&a.locations.length>0;if(a.enabled===!1||!o){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const c=String(a.region_label||(typeof z=="function"?z():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",r=String(a.source_label||"Open-Meteo").trim()||"Open-Meteo",p=String(a.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${c}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),u=i.introWeather;if(!u||!Array.isArray(u.days)||!u.days.length){if(n&&(n.textContent=`${r} \xB7 ${c}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(f,m)=>`
          <div class="intro-weather-day is-skeleton ${m===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${l(p)}</div>`;return}n&&(n.textContent=`${u.regionLabel||c} \xB7 ${u.source||r}`),s&&(u.summaryNote?(s.hidden=!1,s.textContent=u.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=u.days.slice(0,7).map(f=>{const m=Number.isFinite(Number(f.tempLow))&&Number.isFinite(Number(f.tempHigh))?`${f.tempLow}\xB0\u2013${f.tempHigh}\xB0`:"\u2014",g=Number.isFinite(Number(f.popMax))?`\u964D\u96E8 ${f.popMax}%`:"";return`
          <div class="intro-weather-day ${f.isToday?"is-today":""}">
            <span class="intro-weather-wd">${l(f.weekday||"")}</span>
            <span class="intro-weather-date">${l(f.dateLabel||f.date||"")}</span>
            ${yt(f.icon)}
            <span class="intro-weather-cond">${l(f.condition||"")}</span>
            <span class="intro-weather-temp">${l(m)}</span>
            ${g?`<span class="intro-weather-pop">${l(g)}</span>`:""}
          </div>
        `}).join("")}function Ne(){const e=h.introSummaryBody,t=h.introSummaryMeta,n=h.introSummaryToggle,s=h.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const a=i.introSummary;if(!a){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const f=a.updated_at?` \xB7 ${C(a.updated_at)}`:"";t.textContent=`${a.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${f}`}const o=Array.isArray(a.highlights)?a.highlights:[],c=Array.isArray(a.full_sections)?a.full_sections:[],r=c.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const p=o.length?`<ul class="intro-summary-highlights">${o.slice(0,3).map(f=>`
          <li class="intro-summary-highlight-item">
            ${D(f.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${l(f.text||f.summary||"")}</span>
          </li>`).join("")}</ul>`:"",u=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${c.map(f=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${D(f.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${l(f.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${l(f.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${l(a.lead_summary||"")}</p>
      ${p}
      ${u}
    `}function Pe(){const e=h.introFocusList,t=h.introFocusMeta;if(!e)return;const n=typeof be=="function"?be(4):[];if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){e.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,a=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(o=>{const c=o.sourceItem||o,r=o.publishedAt?C(o.publishedAt):"",p=[];r&&p.push(`<time class="story-time">${l(r)}</time>`),o.outletCount>0&&p.push(`<span class="story-gradient-tag">${o.outletCount} \u5247</span>`);const u=p.join(""),f=typeof s=="function"?s(c,o.fp,o.category||"\u7126\u9EDE",u):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${l(o.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${l(o.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${u}</div>
                </div>
                <div class="story-gradient-cover-title">${l(o.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${l(o.fp)}">
            ${f}
          </button>
        `}).join(""),pe(e),O&&(O.disconnect(),O=null),typeof a=="function"){const o=new Map;n.forEach(p=>{const u=String(p.fp||"").trim();u&&o.set(u,p)});const c=p=>{const u=p?.getAttribute("data-intro-focus-fp")||"",f=o.get(u);if(!f||p.dataset.coverRequested==="1")return;p.dataset.coverRequested="1";const m=f.sourceItem||f;a(m,u).then(g=>{if(!g||Array.isArray(g)&&!g.length)return;const v=p.querySelector(".story-gradient-cover");v&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(v,g,"",{isHero:!1})})},r=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&r.length){O=new IntersectionObserver((p,u)=>{for(const f of p)f.isIntersecting&&(u.unobserve(f.target),c(f.target))},{rootMargin:"280px 0px",threshold:0});for(const p of r)O.observe(p)}else r.forEach(c)}}function vt(){He(),Be(),Ne(),Pe(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Qe,syncNavUI:Xe,updateTabIndicator:Ce,renderDashboard:Me,renderStories:F,renderIntroDashboard:vt,renderIntroEmergencyBlock:He,renderIntroWeatherBlock:Be,renderIntroSummaryBlock:Ne,renderIntroFocusBlock:Pe})})();
