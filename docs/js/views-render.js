(()=>{const{VIEW_LABELS:je,WEEKDAY_LABELS:Re,state:i,els:g,isCategoryEnabled:qe,saveStoredPrefs:ze,escapeHtml:l,formatParagraphsHtml:H,isSafeHttpUrl:j,getCategory:ue,getSoftToneClass:R,getTags:te,getContentType:q,buildShortLead:Y,formatTime:T,formatFullEditionDate:G,getTaipeiTodayYYMMDD:ne,getResetAnchorInfo:Oe,normalizeSources:Z,normalizeStructuredPerspectives:me,parseTopicPerspectives:Ue,getDigestLink:ge,getRelatedNewsLinks:We,findGeneratedEdition:Ye,getFilteredArticles:fe,getLongTermTopics:he,getTimelineNodes:ye,getFilteredEmergencyAlerts:be,getIntroFocusItems:ve,normalizeSafeArticleFile:$e,getSiteConfig:z,getSiteBrand:V,getSiteTimezone:J,getCoreRssPublishers:we,resolvePublisherInfo:K,resolvePublisherDisplayName:ke}=window.TonerApp,Se=1024,Ge=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],Ze=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let L=null,B=null,N=null,O=null;const se=new Set,ie=new Set;function Ve(){B&&(B.disconnect(),B=null),N&&(N.disconnect(),N=null)}function re(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(B=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(B&&(B.disconnect(),B=null),Je())},{rootMargin:"420px 0px",threshold:0}),B.observe(e))}function Je(){if(i.view==="live"){const e=fe(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),F())});return}if(i.view==="topics"){const e=he(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,F());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=ye(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(a=>a.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,F();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(a=>{a>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),F())})}}function Ae(e,t){if(!e||!t||se.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;se.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function xe(e,t){if(!e||!t||ie.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;ie.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function D(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof R=="function"?R(n):"tone-0",t].filter(Boolean).join(" ")}">${l(n)}</span>`:""}function oe(e){return e.length?`<div class="tag-row">${e.map(t=>D(`#${t}`,"tag-chip")).join("")}</div>`:""}function Ce(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!g.navInner)return;L||(L=g.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),L.className="pub-tab-indicator",L.setAttribute("aria-hidden","true"),L.parentElement||g.navInner.appendChild(L));const n=g.viewButtons.find(o=>o.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),a=Math.max(16,Math.round(n.offsetWidth-20));if(t){L.classList.add("is-repositioning"),L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${s}px`),L.offsetWidth,L.classList.remove("is-repositioning");return}L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${s}px`)}function Ke(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of g.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),a=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",a?"true":"false")}ze({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&F()}function ae(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function Qe(){const e=i.view==="about",t=ae();for(const n of g.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");g.catAllButton&&(g.catAllButton.setAttribute("aria-pressed",t?"true":"false"),g.catAllButton.classList.toggle("is-active",t));for(const n of g.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),a=!t&&qe(s);n.setAttribute("aria-pressed",a?"true":"false"),n.classList.toggle("is-active",a)}g.categoryBar&&(g.categoryBar.hidden=e),g.controlsWrap&&(g.controlsWrap.hidden=e),g.zoomBar&&(g.zoomBar.hidden=i.view!=="timeline");for(const n of g.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ce)}function Xe(e,t){if(!j(e))return"";const s=`\u8A2A\u554F${(typeof ke=="function"?ke(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${l(e)}" target="_blank" rel="noopener noreferrer">${l(s)}</a>`}function le(e){const t=j(e.url)?e.url:"",n=typeof K=="function"?K({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",a=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),o=n?.id||e.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof R=="function"?R(o):"tone-0"}" title="${l(s)}">${l(s)}</span>
      <span class="related-report-title">${l(a)}</span>
    `;return t?`
        <a class="related-report-item" href="${l(t)}" target="_blank" rel="noopener noreferrer" title="${l(`${s}\uFF1A${a}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${l(`${s}\uFF1A${a}`)}">
        ${r}
      </div>
    `}function et(e){return!e||!e.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(e.fp)}" data-open-edition-fp="${l(e.fp)}" title="${l(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${l(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function tt(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(p=>String(p?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),a=String(e.article_file||n?.article_file||"").trim(),o=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(a)&&!a.includes("..")?a:"",d=e.published_at?T(e.published_at):"",r=d?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${d}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(t)}" data-open-edition-fp="${l(t)}"${o?` data-open-edition-file="${l(o)}"`:""} title="${l(s)}">
          <span class="topic-edition-badge">${l(r)}</span>
          <span class="topic-edition-title">${l(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Te(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(o=>{if(!o||typeof o!="object")return!1;const d=String(o.note||o.update_note||"").trim();return d?!n.includes(d):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(o=>{const d=String(o.note||o.update_note||"").trim(),r=o.updated_at?T(o.updated_at):"",p=r?`\u5F8C\u7E8C\u9032\u5C55\u30FB${r}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${l(p)}</span></div>
            <div class="topic-perspective-content">${H(d,"topic-para")||`<p class="topic-para">${l(d)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}function U(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function nt(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Me(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),a=document.getElementById("metric-monthly-tokens"),o=document.getElementById("metric-monthly-note"),d=nt();if(!e&&!d)return;const r=i.systemStatus,p=Oe(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(e)if(!r)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${p.resetLabel}`),a&&(a.textContent="0 tokens"),o&&(o.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${p.resetLabel}`);else{const u=r.latest_edition||{},c=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(k=>k&&q(k)==="edition").length,h=Date.now()-864e5;let f=0,w=0;for(const k of i.articles||[]){if(!k)continue;const C=new Date(k.published_at||"").getTime();(!Number.isFinite(C)||C>=h)&&(q(k)==="edition"?f+=1:w+=1)}const y=Array.isArray(r.recent_editions)?r.recent_editions:[],$=k=>String(k?.cycle_date||k?.date||"").trim(),v=$(r.latest_edition),m=y.filter(k=>k&&$(k)===p.cycleYYMMDD),b=m.reduce((k,C)=>k+Number(C.total_tokens||0),0),S=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[p.cycleYYMMDD]:void 0,A=S!==void 0&&Number.isFinite(Number(S))?Math.max(Number(S),b):m.length?b:v&&v!==p.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),x=y.filter(k=>k&&$(k).startsWith(`${p.cycleYM}/`)),M=x.reduce((k,C)=>k+Number(C.total_tokens||0),0),E=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[p.cycleYM]:void 0,I=E!==void 0&&Number.isFinite(Number(E))?Math.max(Number(E),M):x.length?M:v&&!v.startsWith(`${p.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(e.textContent=`${c} \u7BC7`,t&&(t.textContent=`${f} / ${w}`),n&&(n.textContent=`${Number(A||0).toLocaleString()} tokens`),s){const k=r.updated_at||u.generated_at;s.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09\xB7 ${T(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${p.resetLabel}\uFF09`}a&&(a.textContent=`${Number(I||0).toLocaleString()} tokens`),o&&(o.textContent=`\u672C\u6708\u7528\u91CF\uFF08${p.cycleYM} \xB7 ${p.resetLabel}\uFF09`)}if(d){const u=r?.storage||{},h=String(u.mode||"").trim().toLowerCase()==="local_json",f=i.githubMeta,w=Number(u.quota_mb??u.total_mb??r?.repo_quota_mb??Se),y=Number.isFinite(w)&&w>0?w:Se,$=f&&typeof f.usedMb=="number"&&Number.isFinite(f.usedMb)?f.usedMb:Number(u.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite($)&&$>=0){const M=Math.min(y,$),E=Math.max(0,y-M),I=Math.min(100,Math.max(0,M/y*100));d.sourceEl.textContent=f?.fullName?`GitHub \xB7 ${f.fullName}`:h?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",d.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${U(M)}\uFF08${I.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${U(E)}\uFF08\u57FA\u6E96 ${U(y)}\uFF09`,d.fillEl.style.width=`${I.toFixed(1)}%`,d.trackEl.setAttribute("aria-valuenow",I.toFixed(1))}else d.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:h?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",d.figuresEl.textContent=h?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${U(y)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${U(y)}\uFF09`,d.fillEl.style.width="0%",d.trackEl.setAttribute("aria-valuenow","0");const v=r?.updated_at||r?.latest_edition?.generated_at||f?.pushedAt||f?.updatedAt,m=v?T(v):"\u2014",b=r?.last_github_sync_at||f?.pushedAt||"",S=b?T(b):"\u5F85\u6BCF\u65E5\u540C\u6B65",A=String(u.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),x=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();h||!i.githubRepo&&!f&&!r?.last_github_sync_at?d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${m} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${A}`:d.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${m} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${A} \xB7 \u914D\u984D\uFF1A${x}`}}function vt(e,t){const n=l(e?.label||t),s=Array.isArray(e?.points)?e.points.map(o=>String(o||"").trim()).filter(Boolean):[],a=s.length?`<ul>${s.map(o=>`<li>${H(o,"side-point-para")||l(o)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${a}</div>`}function st(){return`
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
    `}function it(e,t=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let s=Z(e);const a=ge(e);if(n&&!n.isPrimarySource&&a&&j(a.url)){const m=a.url.replace(/\/+$/,"").toLowerCase();s.some(S=>String(S.url||"").replace(/\/+$/,"").toLowerCase()===m)||(s=[{publisherId:a.publisherId||"",source:a.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:a.url},...s])}const o=me(e.perspectives),d=Ee(o,"\u89C0\u9EDE\u6574\u7406"),r=s.length?`<div class="related-report-list">${s.map(m=>le(m)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',p=te(e),h=`
      <div class="story-tag-actions-row">
        ${oe(p)}
        <div class="story-inline-actions">
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>\u95B1\u8B80\u6A21\u5F0F</span></button>
          ${t}
        </div>
      </div>
    `,f=tt(e.previous_edition),w=H(e.background,"story-paragraph"),y=Te(e.updates,e.background),$=H(e.notice,"notice-paragraph"),v=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"";return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${h}
        ${f}
        ${w?`<div class="story-background">${w}</div>`:""}
        ${y}
        ${d}
        ${$?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${$}</aside>`:""}
        ${v}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${r}
        </section>
      </div>
    `}function rt(){if(!g.storyList)return;const e=typeof V=="function"?V():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:Ge,n=Array.isArray(e.credits)&&e.credits.length?e.credits:Ze,s=t.map((r,p)=>`<span class="pipeline-step">${l(r)}</span>${p<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),a=n.map(r=>r.anchorTarget?`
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
      `).join(""),o=typeof we=="function"?we():[],d=o.length?o.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${l(r.url)}" target="_blank" rel="noopener noreferrer" title="${l(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?D(r.tag,"badge"):""}
            <strong class="about-item-title">${l(r.name)}</strong>
          </div>
          <span class="about-item-url">${l(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';g.storyList.innerHTML=`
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
          <div class="about-cards-list">${d}</div>
        </section>
      </div>
    `,Me()}function ot(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const c=i.editionDateYYMMDD||ne();return{key:c,label:c,level:"day"}}const s=typeof J=="function"?J():"Asia/Taipei",a=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),o=Object.fromEntries(a.formatToParts(n).map(c=>[c.type,c.value])),d=Number(o.year),r=Number(o.month),p=Number(o.day),u=Re[new Date(Date.UTC(d,r-1,p)).getUTCDay()]||"";if(t==="year")return{key:`${d}`,label:`${d} \u5E74`,level:"year"};if(t==="month")return{key:`${d}-${r}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const c=Math.ceil((p+new Date(Date.UTC(d,r-1,1)).getUTCDay())/7);return{key:`${d}-${r}-W${c}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${c} \u9031`,level:"week"}}return{key:`${d}-${r}-${p}`,label:`${d} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(p).padStart(2,"0")} \u65E5\uFF08${u}\uFF09`,level:"day"}}function at(){if(!g.storyList)return;if(!i.feedsLoaded){g.storyList.innerHTML=ce(5);return}const e=ye();if(!e.length){g.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',g.zoomHint&&(g.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(y=>y.weight>=n):e,a=!1;if(!s.length){const y=Math.max(...e.map(v=>v.weight)),$=new Set([...e].sort((v,m)=>m.weight-v.weight).slice(0,Math.min(3,t)).filter(v=>v.weight>=y*.85).map(v=>v.id));s=e.filter(v=>$.has(v.id)),a=!0}if(g.zoomHint){const y=t-s.length;n===0?g.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:a?g.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:g.zoomHint.textContent=y>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const o=s.length,d=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,d),p=o>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,u=e[t-1],c=typeof J=="function"?J():"Asia/Taipei",h=u?.timestamp?G(new Intl.DateTimeFormat("en-CA",{timeZone:c,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(u.timestamp)).replace(/-/g,"/")):G(i.editionDateYYMMDD||ne());let f="";const w=r.map(y=>{const $=ot(y.timestamp,i.timelineZoom),v=$.key!==f?(f=$.key,`<div class="chronicle-stamp chronicle-stamp--${$.level}" role="heading" aria-level="3">${l($.label)}</div>`):"",m=[`chronicle-item--tier-${y.tier}`,y.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",y.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),b=[];y.inTopic&&b.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),y.isNewStage?b.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):y.updateCount>0&&b.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),y.outletCount>=3&&b.push(`<span class="chronicle-cue">${y.outletCount}\u6E90</span>`);const S=y.inTopic&&y.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${y.topicTitle}\uFF08\u6B0A\u91CD ${y.weight}\uFF09`:`${y.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${y.weight}\uFF09`;return`
          ${v}
          <div class="chronicle-item ${m}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${l(T(y.timestamp))}</span>
              ${D(y.category,"chronicle-cat-pill")}
              ${b.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${l(y.id)}" title="${l(S)}">${l(y.title)}</button>
          </div>
        `}).join("");g.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${w}
        ${p?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${l(h)}</div>
      </div>
    `,re()}function lt(e){const t=Z(e);if(t.length)return t;const n=Array.isArray(e.recent_titles)?e.recent_titles.map(o=>String(o||"").trim()).filter(Boolean):[],s=Array.isArray(e.sources)?e.sources.map(o=>String(o||"").trim()).filter(Boolean):[],a=Array.isArray(e.publisher_ids)?e.publisher_ids.map(o=>String(o||"").trim()).filter(Boolean):[];return n.map((o,d)=>{const r=a[d]||s[d]||s[0]||"",p=typeof K=="function"?K(r,"",o):{id:"",displayName:r||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:p.id||a[d]||"",source:p.displayName||r||"\u5A92\u9AD4\u4F86\u6E90",title:o,url:"",publishedAt:""}})}function Ee(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${l(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),a=Array.isArray(n?.points)?n.points.map(p=>String(p||"").trim()).filter(Boolean):[],o=s&&typeof R=="function"?R(s):"tone-0",d=s?`<div class="topic-perspective-actor"><span class="soft-pill ${o}">${l(s)}</span></div>`:"",r=a.length?a.map(p=>`<p class="topic-para">${l(p)}</p>`).join(""):"";return!d&&!r?"":`
                <div class="topic-perspective-row">
                  ${d}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function ct(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>`
            <div class="topic-reflection-item">
              ${H(t,"topic-para")}
            </div>
          `).join("")}
        </div>
      </div>
    `}function dt(){if(!g.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){g.storyList.innerHTML=ce(4);return}const e=he();if(!e.length){const r=!ae();g.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=e.findIndex((p,u)=>String(p.id||`topic-${u}`)===i.expandedTopicId);r>=t&&(t=r+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,a=n.map((r,p)=>{const u=String(r.id||`topic-${p}`),c=Number(r.report_count??r.hit_count??1),h=i.expandedTopicId===u,f=T(r.updated_at||r.created_at),w=`<time class="story-time">${l(f)}</time><span class="story-gradient-tag">${c} \u5247</span>`,y=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,u,"\u8B70\u984C",w):"";return`
          <button
            type="button"
            class="poker-topic-card ${h?"is-selected":""}"
            data-toggle-topic="${l(u)}"
            aria-expanded="${h?"true":"false"}"
          >
            ${y}
          </button>
        `}).join(""),o=e.find((r,p)=>String(r.id||`topic-${p}`)===i.expandedTopicId);let d="";if(o){const r=te(o),p=o.issue_title||o.title||"\u672A\u547D\u540D\u8B70\u984C",u=o.summary||o.context||o.latest_observation||"",c=Number(o.report_count??o.hit_count??1),h=Ye(o),f=lt(o),w=h?.fp&&(i.detailCache.get(h.fp)||(i.articles||[]).find(k=>String(k?.fp||"")===h.fp))||null,y=o.perspectives??o.stances??o.viewpoints??null,$=Ue(y),v=w?.perspectives?me(w.perspectives):[],m=[],b=new Map;for(const k of[...$,...v]){const C=String(k?.actor||"").trim(),W=Array.isArray(k?.points)?k.points.map(_=>String(_||"").trim()).filter(Boolean):[];if(!(!C&&!W.length))if(C&&b.has(C)){const _=b.get(C);for(const ee of W)_.points.includes(ee)||_.points.push(ee)}else{const _={actor:C,points:[...new Set(W)]};m.push(_),C&&b.set(C,_)}}const S=String(w?.background||"").trim(),A=S?H(S,"story-paragraph"):"",x=w?.updates?Te(w.updates,S):"",M=Array.isArray(o.reflection)?o.reflection:[],E=f.length?`<div class="related-report-list">${f.map(k=>le(k)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',I=Q(o.updated_at||o.created_at);d=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${l(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${c} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${I?` datetime="${l(I)}"`:""} itemprop="datePublished">${l(T(o.updated_at||o.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${l(p)}</h1>
          ${oe(r)}
          ${u?`<div class="story-background" itemprop="articleBody">${H(u,"story-paragraph")}</div>`:""}
          ${et(h)}
          <div class="story-expanded-body topic-expanded-body">
            ${A?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${A}</div>${x}</section>`:""}
            ${Ee(m,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${ct(M)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${f.length}\uFF09</span>
              ${E}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${l(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return g.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${a}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${d}
    `,n}function pt(e,t=[]){const n=[...Array.isArray(t)?t:[],...We(e)];if(!n.length)return"";const s=new Set,a=[];for(const d of n){const r=String(d.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),a.push(d))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${a.slice(0,4).map(d=>le({publisherId:d.publisherId||d.publisher_id||"",source:d.source||"\u76F8\u95DC\u5A92\u9AD4",title:d.title,url:d.url})).join("")}</div>`}function ce(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function ut(e,t){const n=ue(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",a=T(e.published_at);return`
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
    `}function Q(e){const t=String(e||"").trim();if(!t)return"";const n=new Date(t);return Number.isNaN(n.getTime())?"":n.toISOString()}function mt(e,t){const n=ue(e),s=Z(e).length,a=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",o=Y(e.background),d=T(e.published_at),r=Q(e.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${l(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${l(t)}">
          <div class="edition-card-meta">
            <span class="edition-kicker">\u591A\u6E90\u5F59\u6574</span>
            ${D(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${d?`<time class="edition-card-time story-time"${r?` datetime="${l(r)}"`:""}>${l(d)}</time>`:""}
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
    `}function de(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function pe(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>de(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&de(t)},{once:!0}),t.complete&&t.naturalWidth===0&&de(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Ie(e,t,n,s=""){const a=document.body.classList.contains("is-focus-reading-mode");return`
      <nav class="story-footer story-footer--reading${s&&!a?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${l(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${l(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          ${a?'<button type="button" class="action-btn reader-mode-toggle-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>\u9000\u51FA\u95B1\u8B80</span></button>':""}
          ${a?"":s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${l(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function gt(e,t,n="",s=""){const a=q(e),o=window.TonerApp?.renderCoverSlotHtml,d=window.TonerApp?.renderExternalRelatedMediaHtml,r=Le(e,t,{expanded:!0});if(a==="digest"){const S=e.background||e.digest||e.summary||"",A=ge(e),x=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,M=typeof d=="function"?d(e):"",E=H(S,"story-paragraph"),C=`
        <div class="story-tag-actions-row">
          ${oe(te(e))}
          <div class="story-inline-actions">
            <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>\u95B1\u8B80\u6A21\u5F0F</span></button>
            ${r}
          </div>
        </div>
      `,W=T(e.published_at),_=Q(e.published_at),ee=`<time class="story-time"${_?` datetime="${l(_)}"`:""} itemprop="datePublished">${l(W)}</time>`,bt=typeof o=="function"?o(e,t,"\u9078\u8B80",ee,{headingTag:"h1",itemprop:"headline"}):"",Pe=[];x&&!x.isPrimarySource&&A&&j(A.url)&&Pe.push({publisherId:A.publisherId||"",source:A.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:A.url});const De=pt(e,Pe),Fe=!M&&A&&j(A.url);return`
        <article class="story-card list-active-card is-hydrating-in" data-fp="${l(t)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${bt}
          ${C}
          ${E?`<div class="story-lead" itemprop="articleBody">${E}</div>`:""}
          ${Fe||M||De?`
            <footer class="story-footer story-footer--digest">
              ${Fe?Xe(A.url,A.publisher):""}
              ${M}
              ${De}
            </footer>
          `:""}
          ${Ie(t,n,s,r)}
        </article>
      `}const p=i.detailLoadingFp===t&&!i.detailCache.has(t),u=i.detailCache.has(t)?i.detailCache.get(t):e,c=!!i.editionDetailExpanded,h=Z(u).length,f=Y(u.background),w=T(u.published_at),y=Q(u.published_at),$=`<time class="story-time"${y?` datetime="${l(y)}"`:""} itemprop="datePublished">${l(w)}</time><span class="story-source-count">${h} \u5247\u4F86\u6E90</span>`,v=typeof o=="function"?o(u,t,"\u591A\u6E90\u5F59\u6574",$,{headingTag:"h1",itemprop:"headline"}):"";let m="";p?m=`
        ${f?`<p class="story-lead" itemprop="articleBody">${l(f)}</p>`:""}
        ${st()}
      `:c?m=it(u,r):f&&(m=`<p class="story-lead" itemprop="articleBody">${l(f)}</p>`);const b=i.highlightedFp===t;return`
      <article class="story-card list-active-card ${c&&!p?"is-expanded":""} ${b?"is-share-target":""} is-hydrating-in" data-fp="${l(t)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${v}
        ${m}
        ${Ie(t,n,s,r)}
      </article>
    `}function P(e,t,n,s){let a=document.querySelector(e);!a&&s&&(a=document.createElement("meta"),a.setAttribute(t,n),document.head.appendChild(a)),a&&a.setAttribute("content",String(s||""))}function ft(){const e=typeof V=="function"?V():i.siteConfig?.brand||{},t=String(e?.name||"Public News Excerpt Reader").trim(),n=String(e?.description||"").trim();let s="",a="",o=!1;if(i.view==="live"&&i.activeItemFp){const u=i.activeItemFp,c=i.detailCache.get(u)||(i.articles||[]).find((h,f)=>String(h?.fp||`item-${f}`)===u)||null;c&&c.title&&(s=String(c.title).trim(),a=Y(c.background||c.digest||c.summary||"")||n,o=!0)}else if(i.view==="topics"&&i.expandedTopicId){const u=(i.topics||[]).find((c,h)=>String(c?.id||`topic-${h}`)===i.expandedTopicId);u&&(s=String(u.issue_title||u.title||"").trim(),a=Y(u.summary||u.context||u.latest_observation||"")||n,o=!!s)}const d=g.introDashboard||document.getElementById("intro-dashboard"),r=g.introWeatherBlock||document.getElementById("intro-weather-block"),p=g.introEmergencyBlock||document.getElementById("intro-emergency-block");r&&r.setAttribute("role","complementary"),p&&p.setAttribute("role","complementary"),o&&s?(document.title=`${s}\uFF5C${t}`,document.documentElement.setAttribute("data-reader-article","true"),d&&d.setAttribute("role","complementary"),P('meta[property="og:type"]',"property","og:type","article"),P('meta[property="og:title"]',"property","og:title",s),a&&(P('meta[property="og:description"]',"property","og:description",a),P('meta[name="description"]',"name","description",a))):(document.title=t,document.documentElement.removeAttribute("data-reader-article"),d&&d.removeAttribute("role"),P('meta[property="og:type"]',"property","og:type","website"),P('meta[property="og:title"]',"property","og:title",t),n&&(P('meta[property="og:description"]',"property","og:description",n),P('meta[name="description"]',"name","description",n)))}function F(){if(!g.storyList)return;if(Ve(),ft(),g.editionHeading&&(g.editionHeading.textContent=je[i.view]||"\u65B0\u805E"),g.editionDate&&(g.editionDate.textContent=i.editionDateYYMMDD?G(i.editionDateYYMMDD):G(ne())),i.view==="about")return rt();if(i.view==="timeline")return at();if(i.view==="topics"){const c=dt()||[];pe(g.storyList),re();const h=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof h=="function"&&c.length){const f=new Map;c.forEach(($,v)=>{f.set(String($.id||`topic-${v}`),$)});const w=$=>{const v=$?.getAttribute("data-toggle-topic")||"",m=f.get(v);!m||$.dataset.coverRequested==="1"||($.dataset.coverRequested="1",h(m,v).then(b=>{if(!b||Array.isArray(b)&&!b.length||i.view!=="topics")return;const S=$.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,b,"",{isHero:!1})}))},y=[...g.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){N=new IntersectionObserver(($,v)=>{for(const m of $)m.isIntersecting&&(v.unobserve(m.target),w(m.target))},{rootMargin:"260px 0px",threshold:0});for(const $ of y)N.observe($)}else y.slice(0,8).forEach(w)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){g.storyList.innerHTML=ce(6);return}const e=fe();if(!e.length){const c=!ae();g.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${c?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const c=e.findIndex((h,f)=>String(h.fp||`item-${f}`)===t);c>=n&&(n=c+6,i.visibleStoryCount=n)}const s=e.slice(0,n),a=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,o=[];let d=[];const r=()=>{d.length&&(o.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${d.join("")}</div>`),d=[])},p=new Map;s.forEach((c,h)=>{const f=String(c.fp||`item-${h}`);if(p.set(f,c),i.activeItemFp===f){r();const w=h>0?e[h-1]:null,y=h<e.length-1?e[h+1]:null,$=w?String(w.fp||`item-${h-1}`):"",v=y?String(y.fp||`item-${h+1}`):"";o.push(gt(c,f,$,v));return}q(c)==="edition"?(r(),o.push(mt(c,f))):d.push(ut(c,f))}),r(),a&&o.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>'),g.storyList.innerHTML=o.join(""),pe(g.storyList),re();const u=[...g.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&u.length){N=new IntersectionObserver((h,f)=>{for(const w of h){if(!w.isIntersecting)continue;f.unobserve(w.target);const y=w.target.getAttribute("data-fp")||"",$=p.get(y);$&&(q($)==="edition"?Ae($,y):xe($,y))}},{rootMargin:"160px 0px",threshold:0});let c=0;for(const h of u){const f=h.getAttribute("data-fp")||"";f&&(h.classList.contains("edition-preview-card")?se.has(f)||N.observe(h):c<16&&!ie.has(f)&&(c+=1,N.observe(h)))}}if(t){const c=e.findIndex((v,m)=>String(v.fp||`item-${m}`)===t),h=c>=0?e[c]:null,f=h&&i.detailCache.has(t)?i.detailCache.get(t):h,w=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;f&&typeof w=="function"&&w(f,t).then(v=>{if(!v||Array.isArray(v)&&!v.length||i.activeItemFp!==t)return;const b=g.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");b&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(b,v,"",{isHero:!0})});const y=c>0?e[c-1]:null,$=c>=0&&c<e.length-1?e[c+1]:null;for(const[v,m]of[[$,c+1],[y,c-1]]){if(!v)continue;const b=String(v.fp||`item-${m}`);q(v)==="edition"?Ae(v,b):xe(v,b)}}}function ht(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function X(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function _e(){const e=g.introEmergencyBlock,t=g.introEmergencyList,n=g.introEmergencyMeta,s=g.introEmergencyToggle,a=g.introEmergencyControls,o=g.introEmergencyCats,d=g.introEmergencyExpiredToggle;if(!e||!t)return;const r=(typeof z=="function"?z():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){e.hidden=!0;return}e.hidden=!1;const p=String(r.source_name||"").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),X(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const u=i.introEmergencyError;if(u){e.classList.remove("is-collapsed","is-clickable"),X(e);const m=u.timestamp?T(u.timestamp):"";n&&(n.textContent=m?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${m}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${l(u.message||`${p||"\u793A\u8B66"} ${u.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${l(`[ERROR LOG] ${u.timestamp||""}
URL: ${u.url||""}
Detail: ${u.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const c=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],h=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],f=c.filter(m=>m.isExpired).length;if(!i.introEmergencyExpanded){const m=c.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",m),m?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):X(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),a&&(a.hidden=!0),!h.length){n&&(n.textContent=f>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${f} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const b=h.length,A=((Number(i.introEmergencyTickerIdx)||0)%b+b)%b;i.introEmergencyTickerIdx=A;const x=h[A],M=x.summary||x.title||"";n&&(n.textContent=b>1?`\u751F\u6548\u4E2D ${b} \u5247 \xB7 ${A+1}/${b} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${b>1?"is-flipping":""}" data-ticker-index="${A}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${l(x.category)}</span>
            <p class="intro-emergency-ticker-summary">${l(M)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),X(e);const w=i.introEmergencyShowExpired?c:h,y=[];for(const m of w){const b=String(m?.category||"").trim();b&&!y.includes(b)&&y.push(b)}i.introEmergencyCategory!=="all"&&!y.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const $=typeof be=="function"?be():h,v=i.introEmergencyUpdatedAt?T(i.introEmergencyUpdatedAt):"";if(n){const m=p?`${p} `:"",b=h.length?`${m}\u751F\u6548\u4E2D ${h.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=v?`${b} \xB7 \u66F4\u65B0 ${v}`:b}if(a){const m=c.length>0;if(a.hidden=!m,m){if(o){const b=[{value:"all",label:`\u5168\u90E8\uFF08${w.length}\uFF09`},...y.map(S=>({value:S,label:`${S}\uFF08${w.filter(A=>A.category===S).length}\uFF09`}))];o.innerHTML=b.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${l(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${l(S.label)}</button>`).join("")}d&&(d.hidden=f===0,d.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),d.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${f}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!$.length){const m=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let b="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";m&&w.length>0?b="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&f>0&&(b=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${f} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${l(b)}</div>`;return}t.innerHTML=$.map(m=>{const b=m.updatedAt?`\u66F4\u65B0 ${T(m.updatedAt)}`:"",S=[m.author||m.source,b].filter(Boolean),A=m.effectiveStr||m.effective||"",x=m.expiresStr||m.expires||"",M=A&&x?`${A} \uFF5E ${x}`:A?`${A} \u8D77`:x?`\u81F3 ${x}`:"",E=m.cap_url||m.url||"",k=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(E)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",C=E&&j(E)?`<a class="intro-emergency-link" href="${l(E)}" target="_blank" rel="noopener noreferrer">${k}</a>`:"";return`
          <div class="intro-emergency-item ${m.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${l(m.category)}</span>
              ${m.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${l(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${l(m.title)}</h3>
            ${M?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${l(M)}</p>`:""}
            ${m.summary?`<p class="intro-emergency-summary">${l(m.summary)}</p>`:""}
            ${C}
          </div>
        `}).join("")}function He(){const e=g.introWeatherBlock||document.getElementById("intro-weather-block"),t=g.introWeatherGrid,n=g.introWeatherMeta,s=g.introWeatherNote;if(!t)return;const a=(typeof z=="function"?z():i.siteConfig)?.frontend?.weather||{},o=Array.isArray(a.locations)&&a.locations.length>0;if(a.enabled===!1||!o){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const d=String(a.region_label||(typeof z=="function"?z():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",r=String(a.source_label||"Open-Meteo").trim()||"Open-Meteo",p=String(a.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${d}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),u=i.introWeather;if(!u||!Array.isArray(u.days)||!u.days.length){if(n&&(n.textContent=`${r} \xB7 ${d}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(c,h)=>`
          <div class="intro-weather-day is-skeleton ${h===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${l(p)}</div>`;return}n&&(n.textContent=`${u.regionLabel||d} \xB7 ${u.source||r}`),s&&(u.summaryNote?(s.hidden=!1,s.textContent=u.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=u.days.slice(0,7).map(c=>{const h=Number.isFinite(Number(c.tempLow))&&Number.isFinite(Number(c.tempHigh))?`${c.tempLow}\xB0\u2013${c.tempHigh}\xB0`:"\u2014",f=Number.isFinite(Number(c.popMax))?`\u964D\u96E8 ${c.popMax}%`:"";return`
          <div class="intro-weather-day ${c.isToday?"is-today":""}">
            <span class="intro-weather-wd">${l(c.weekday||"")}</span>
            <span class="intro-weather-date">${l(c.dateLabel||c.date||"")}</span>
            ${ht(c.icon)}
            <span class="intro-weather-cond">${l(c.condition||"")}</span>
            <span class="intro-weather-temp">${l(h)}</span>
            ${f?`<span class="intro-weather-pop">${l(f)}</span>`:""}
          </div>
        `}).join("")}function Be(){const e=g.introSummaryBody,t=g.introSummaryMeta,n=g.introSummaryToggle,s=g.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const a=i.introSummary;if(!a){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const c=a.updated_at?` \xB7 ${T(a.updated_at)}`:"";t.textContent=`${a.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${c}`}const o=Array.isArray(a.highlights)?a.highlights:[],d=Array.isArray(a.full_sections)?a.full_sections:[],r=d.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const p=o.length?`<ul class="intro-summary-highlights">${o.slice(0,3).map(c=>`
          <li class="intro-summary-highlight-item">
            ${D(c.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${l(c.text||c.summary||"")}</span>
          </li>`).join("")}</ul>`:"",u=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${d.map(c=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${D(c.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${l(c.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${l(c.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${l(a.lead_summary||"")}</p>
      ${p}
      ${u}
    `}function Ne(){const e=g.introFocusList,t=g.introFocusMeta;if(!e)return;const n=typeof ve=="function"?ve(4):[];if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),!n.length){if(!i.feedsLoaded){e.innerHTML=Array.from({length:4},()=>`
          <div class="intro-focus-card is-skeleton" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
            <div class="intro-focus-skeleton-lines">
              <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
              <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
            </div>
          </div>
        `).join("");return}e.innerHTML='<div class="intro-focus-empty">\u76EE\u524D\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const s=window.TonerApp?.renderGradientCoverCardHtml,a=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(o=>{const d=o.sourceItem||o,r=o.publishedAt?T(o.publishedAt):"",p=[];r&&p.push(`<time class="story-time">${l(r)}</time>`),o.outletCount>0&&p.push(`<span class="story-gradient-tag">${o.outletCount} \u5247</span>`);const u=p.join(""),c=typeof s=="function"?s(d,o.fp,o.category||"\u7126\u9EDE",u):`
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
            ${c}
          </button>
        `}).join(""),pe(e),O&&(O.disconnect(),O=null),typeof a=="function"){const o=new Map;n.forEach(p=>{const u=String(p.fp||"").trim();u&&o.set(u,p)});const d=p=>{const u=p?.getAttribute("data-intro-focus-fp")||"",c=o.get(u);if(!c||p.dataset.coverRequested==="1")return;p.dataset.coverRequested="1";const h=c.sourceItem||c;a(h,u).then(f=>{if(!f||Array.isArray(f)&&!f.length)return;const w=p.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,f,"",{isHero:!1})})},r=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&r.length){O=new IntersectionObserver((p,u)=>{for(const c of p)c.isIntersecting&&(u.unobserve(c.target),d(c.target))},{rootMargin:"280px 0px",threshold:0});for(const p of r)O.observe(p)}else r.forEach(d)}}function yt(){_e(),He(),Be(),Ne(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Ke,syncNavUI:Qe,updateTabIndicator:Ce,renderDashboard:Me,renderStories:F,renderIntroDashboard:yt,renderIntroEmergencyBlock:_e,renderIntroWeatherBlock:He,renderIntroSummaryBlock:Be,renderIntroFocusBlock:Ne})})();
