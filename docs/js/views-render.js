(()=>{const{VIEW_LABELS:Ze,WEEKDAY_LABELS:Ke,state:i,els:y,isCategoryEnabled:Ge,saveStoredPrefs:Ve,escapeHtml:c,formatParagraphsHtml:P,isSafeHttpUrl:O,getCategory:ye,getSoftToneClass:U,getTags:J,getContentType:W,buildShortLead:X,formatTime:M,formatFullEditionDate:Q,getTaipeiTodayYYMMDD:ae,getResetAnchorInfo:Je,normalizeSourceUrlKey:be,articleMatchesFp:ve,normalizeSources:Z,normalizeStructuredPerspectives:$e,parseTopicPerspectives:Xe,getDigestLink:we,getRelatedNewsLinks:Qe,findGeneratedEdition:et,getFilteredArticles:Se,getLongTermTopics:Ae,getTimelineNodes:ke,getFilteredEmergencyAlerts:Ce,getIntroFocusItems:xe,normalizeSafeArticleFile:ee,getSiteConfig:Y,getSiteBrand:te,getSiteTimezone:ne,getCoreRssPublishers:Te,resolvePublisherInfo:se,resolvePublisherDisplayName:Me}=window.TonerApp,Le=1024,tt=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],nt=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let _=null,D=null,F=null,R=null;const le=new Set,ce=new Set;function st(){D&&(D.disconnect(),D=null),F&&(F.disconnect(),F=null)}function de(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(D=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(D&&(D.disconnect(),D=null),it())},{rootMargin:"420px 0px",threshold:0}),D.observe(e))}function it(){if(i.view==="live"){const e=Se(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,q();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),q())});return}if(i.view==="topics"){const e=Ae(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,q());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=ke(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(a=>a.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,q();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(a=>{a>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),q())})}}function Ee(e,t){if(!e||!t||le.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;le.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function _e(e,t){if(!e||!t||ce.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;ce.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function z(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof U=="function"?U(n):"tone-0",t].filter(Boolean).join(" ")}">${c(n)}</span>`:""}function pe(e){return e.length?`<div class="tag-row">${e.map(t=>z(`#${t}`,"tag-chip")).join("")}</div>`:""}function Ie(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!y.navInner)return;_||(_=y.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),_.className="pub-tab-indicator",_.setAttribute("aria-hidden","true"),_.parentElement||y.navInner.appendChild(_));const n=y.viewButtons.find(p=>p.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),a=Math.max(16,Math.round(n.offsetWidth-20));if(t){_.classList.add("is-repositioning"),_.style.setProperty("--indicator-w",`${a}px`),_.style.setProperty("--indicator-x",`${s}px`),_.offsetWidth,_.classList.remove("is-repositioning");return}_.style.setProperty("--indicator-w",`${a}px`),_.style.setProperty("--indicator-x",`${s}px`)}function rt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of y.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),a=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",a?"true":"false")}Ve({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&q()}function ue(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function ot(){const e=i.view==="about",t=ue();for(const n of y.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");y.catAllButton&&(y.catAllButton.setAttribute("aria-pressed",t?"true":"false"),y.catAllButton.classList.toggle("is-active",t));for(const n of y.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),a=!t&&Ge(s);n.setAttribute("aria-pressed",a?"true":"false"),n.classList.toggle("is-active",a)}y.categoryBar&&(y.categoryBar.hidden=e),y.controlsWrap&&(y.controlsWrap.hidden=e),y.zoomBar&&(y.zoomBar.hidden=i.view!=="timeline");for(const n of y.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ie)}function at(e,t){if(!O(e))return"";const s=`\u8A2A\u554F${(typeof Me=="function"?Me(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${c(e)}" target="_blank" rel="noopener noreferrer">${c(s)}</a>`}function me(e){const t=O(e.url)?e.url:"",n=typeof se=="function"?se({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",a=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),p=n?.id||e.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof U=="function"?U(p):"tone-0"}" title="${c(s)}">${c(s)}</span>
      <span class="related-report-title">${c(a)}</span>
    `;return t?`
        <a class="related-report-item" href="${c(t)}" target="_blank" rel="noopener noreferrer" title="${c(`${s}\uFF1A${a}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${c(`${s}\uFF1A${a}`)}">
        ${r}
      </div>
    `}function lt(e){if(!e||!e.fp)return"";const t=typeof ee=="function"?ee(e.articleFile||e.article_file||""):"";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${c(e.fp)}" data-open-edition-fp="${c(e.fp)}"${t?` data-open-edition-file="${c(t)}"`:""} title="${c(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${c(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ct(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(f=>String(f?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),a=String(e.article_file||n?.article_file||"").trim(),p=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(a)&&!a.includes("..")?a:"",l=e.published_at?M(e.published_at):"",r=l?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${l}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${c(t)}" data-open-edition-fp="${c(t)}"${p?` data-open-edition-file="${c(p)}"`:""} title="${c(s)}">
          <span class="topic-edition-badge">${c(r)}</span>
          <span class="topic-edition-title">${c(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function He(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(p=>{if(!p||typeof p!="object")return!1;const l=String(p.note||p.update_note||"").trim();return l?!n.includes(l):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(p=>{const l=String(p.note||p.update_note||"").trim(),r=p.updated_at||p.at||"",f=r?M(r):"",o=f?`\u5F8C\u7E8C\u9032\u5C55\u30FB${f}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${c(o)}</span></div>
            <div class="topic-perspective-content">${P(l,"topic-para")||`<p class="topic-para">${c(l)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}const Be=100,dt=40,pt=new Set(["youtube","ptt","plurk","bahamut","dcard","threads"]),Ne=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.ptt.cc","ptt.cc","www.plurk.com","plurk.com","forum.gamer.com.tw","www.dcard.tw","dcard.tw","www.threads.net","threads.net","www.threads.com","threads.com"]),ut={youtube:{fallbackLabel:"YouTube",pillClass:"tone-2"},ptt:{fallbackLabel:"PTT",pillClass:"tone-1"},plurk:{fallbackLabel:"Plurk \u5657\u6D6A",pillClass:"tone-3"},bahamut:{fallbackLabel:"\u5DF4\u54C8\u59C6\u7279",pillClass:"tone-4"},dcard:{fallbackLabel:"Dcard",pillClass:"tone-5"},threads:{fallbackLabel:"Threads",pillClass:"tone-6"}},mt=/^\/f\/[A-Za-z0-9_]+\/p\/\d{6,12}(?:#b\d+)?$/,ft=/^\/(?:@[A-Za-z0-9._]{1,32}\/post\/[A-Za-z0-9_-]{6,32}|t\/[A-Za-z0-9_-]{6,32})\/?$/,gt=/^(?!localhost$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/,ht=/^\d{1,3}(?:\.\d{1,3}){3}$/;function yt(e,t="",n=""){if(!O(e))return!1;try{const s=new URL(String(e).trim());if(s.protocol!=="https:"||s.username||s.password)return!1;const a=s.hostname.toLowerCase();return t==="dcard"&&String(n||"").startsWith("Dcard \u8F49\u5F15")&&!Ne.has(a)?!(!a||ht.test(a)||!gt.test(a)||a.includes("bing.com")||a.includes("docomo.ne.jp")):!(!Ne.has(a)||t==="ptt"&&!s.pathname.startsWith("/bbs/")||t==="plurk"&&!s.pathname.startsWith("/p/")||t==="bahamut"&&(a!=="forum.gamer.com.tw"||!s.pathname.startsWith("/C.php"))||t==="dcard"&&!mt.test(s.pathname+(s.hash||""))||t==="threads"&&!ft.test(s.pathname))}catch{return!1}}function Pe(e,t){return`${String(e||"").trim().toLowerCase()}:${String(t||"").replace(/\s+/g," ").trim().slice(0,32)}`}function De(e,t={}){if(!Array.isArray(e)||!e.length)return"";const n=String(t.heading||"\u793E\u7FA4\u98A8\u5411").trim()||"\u793E\u7FA4\u98A8\u5411",s=String(t.ariaLabel||`${n}\uFF08\u539F\u6587\u7247\u6BB5\uFF09`).trim(),a=t.extraClass?` ${String(t.extraClass).trim()}`:"",p=t.excludeKeys instanceof Set?t.excludeKeys:new Set,l=[],r=new Set(p);for(const o of e){if(!o||typeof o!="object")continue;const u=String(o.platform||"").trim().toLowerCase();if(!pt.has(u))continue;const d=ut[u]||{fallbackLabel:"\u793E\u7FA4",pillClass:"tone-1"},m=String(o.source_label||d.fallbackLabel).trim().slice(0,28),b=String(o.url||"").trim();if(!yt(b,u,m))continue;let h=String(o.excerpt||"").replace(/\s+/g," ").trim();if(!h)continue;let w=!!o.truncated;h.length>Be&&(h=h.slice(0,Be).trimEnd(),w=!0);const v=Pe(u,h);if(r.has(v))continue;r.add(v);const g=String(o.author||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/\s+/g," ").trim().replace(/[:：]+$/,"").trim().slice(0,36),$=String(o.title||"").replace(/\s+/g," ").trim().slice(0,80);if(l.push({platform:u,pillClass:d.pillClass,sourceLabel:m,author:g,excerpt:h,truncated:w,url:b,title:$}),l.length>=dt)break}if(!l.length)return"";const f=l.map(o=>{const u=o.truncated?`<a class="community-comment-ellipsis" href="${c(o.url)}" target="_blank" rel="noopener noreferrer" title="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u9EDE\u64CA\u524D\u5F80\u539F\u7AD9\u67E5\u770B\u5B8C\u6574\u7559\u8A00" aria-label="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u524D\u5F80\u539F\u7AD9\u67E5\u770B">\u2026</a>`:"",d=o.author?`<strong class="community-comment-author">${c(o.author)}\uFF1A</strong>`:"",m=o.title?`${o.sourceLabel}\uFF5C${o.title}`:o.sourceLabel;return`
          <li class="community-comment-item">
            <div class="community-comment-meta">
              <span class="soft-pill ${o.pillClass} community-comment-source" title="${c(m)}">${c(o.sourceLabel)}</span>
              <a class="community-comment-origin" href="${c(o.url)}" target="_blank" rel="noopener noreferrer" title="${c(m)}">\u67E5\u770B\u539F\u6587 \u2197</a>
            </div>
            <p class="community-comment-text">${d}${c(o.excerpt)}${u}</p>
          </li>
        `}).join("");return`
      <section class="community-comments-panel${a}" aria-label="${c(s)}">
        <div class="community-comments-head">
          <h4 class="detail-subheading community-comments-heading">${c(n)}\uFF08${l.length}\uFF09</h4>
        </div>
        <ul class="community-comments-list">${f}</ul>
      </section>
    `}function K(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function bt(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Fe(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),a=document.getElementById("metric-monthly-tokens"),p=document.getElementById("metric-monthly-note"),l=bt();if(!e&&!l)return;const r=i.systemStatus,f=Je(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(e)if(!r)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${f.resetLabel}`),a&&(a.textContent="0 tokens"),p&&(p.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${f.resetLabel}`);else{const o=r.latest_edition||{},u=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(k=>k&&W(k)==="edition").length,d=Date.now()-864e5;let m=0,b=0;for(const k of i.articles||[]){if(!k)continue;const H=new Date(k.published_at||"").getTime();(!Number.isFinite(H)||H>=d)&&(W(k)==="edition"?m+=1:b+=1)}const h=Array.isArray(r.recent_editions)?r.recent_editions:[],w=k=>String(k?.cycle_date||k?.date||"").trim(),v=w(r.latest_edition),g=h.filter(k=>k&&w(k)===f.cycleYYMMDD),$=g.reduce((k,H)=>k+Number(H.total_tokens||0),0),A=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[f.cycleYYMMDD]:void 0,S=A!==void 0&&Number.isFinite(Number(A))?Math.max(Number(A),$):g.length?$:v&&v!==f.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),x=h.filter(k=>k&&w(k).startsWith(`${f.cycleYM}/`)),C=x.reduce((k,H)=>k+Number(H.total_tokens||0),0),L=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[f.cycleYM]:void 0,I=L!==void 0&&Number.isFinite(Number(L))?Math.max(Number(L),C):x.length?C:v&&!v.startsWith(`${f.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(e.textContent=`${u} \u7BC7`,t&&(t.textContent=`${m} / ${b}`),n&&(n.textContent=`${Number(S||0).toLocaleString()} tokens`),s){const k=r.updated_at||o.generated_at;s.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${f.resetLabel}\uFF09\xB7 ${M(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${f.resetLabel}\uFF09`}a&&(a.textContent=`${Number(I||0).toLocaleString()} tokens`),p&&(p.textContent=`\u672C\u6708\u7528\u91CF\uFF08${f.cycleYM} \xB7 ${f.resetLabel}\uFF09`)}if(l){const o=r?.storage||{},d=String(o.mode||"").trim().toLowerCase()==="local_json",m=i.githubMeta,b=Number(o.quota_mb??o.total_mb??r?.repo_quota_mb??Le),h=Number.isFinite(b)&&b>0?b:Le,w=m&&typeof m.usedMb=="number"&&Number.isFinite(m.usedMb)?m.usedMb:Number(o.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite(w)&&w>=0){const C=Math.min(h,w),L=Math.max(0,h-C),I=Math.min(100,Math.max(0,C/h*100));l.sourceEl.textContent=m?.fullName?`GitHub \xB7 ${m.fullName}`:d?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",l.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${K(C)}\uFF08${I.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${K(L)}\uFF08\u57FA\u6E96 ${K(h)}\uFF09`,l.fillEl.style.width=`${I.toFixed(1)}%`,l.trackEl.setAttribute("aria-valuenow",I.toFixed(1))}else l.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:d?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",l.figuresEl.textContent=d?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${K(h)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${K(h)}\uFF09`,l.fillEl.style.width="0%",l.trackEl.setAttribute("aria-valuenow","0");const v=r?.updated_at||r?.latest_edition?.generated_at||m?.pushedAt||m?.updatedAt,g=v?M(v):"\u2014",$=r?.last_github_sync_at||m?.pushedAt||"",A=$?M($):"\u5F85\u6BCF\u65E5\u540C\u6B65",S=String(o.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),x=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d||!i.githubRepo&&!m&&!r?.last_github_sync_at?l.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${g} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${S}`:l.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${g} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${A} \xB7 \u4FDD\u7559\uFF1A${S} \xB7 \u914D\u984D\uFF1A${x}`}}function Nt(e,t){const n=c(e?.label||t),s=Array.isArray(e?.points)?e.points.map(p=>String(p||"").trim()).filter(Boolean):[],a=s.length?`<ul>${s.map(p=>`<li>${P(p,"side-point-para")||c(p)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${a}</div>`}function vt(){return`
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
    `}function $t(e,t=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let s=Z(e);const a=we(e);if(n&&!n.isPrimarySource&&a&&O(a.url)){const S=a.url.replace(/\/+$/,"").toLowerCase();s.some(C=>String(C.url||"").replace(/\/+$/,"").toLowerCase()===S)||(s=[{publisherId:a.publisherId||"",source:a.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:a.url},...s])}const p=$e(e.perspectives),l=Re(p,"\u89C0\u9EDE\u6574\u7406"),r=s.length?`<div class="related-report-list">${s.map(S=>me(S)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',f=J(e),o=pe(f),u=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,d=`
      <div class="story-tag-actions-row">
        ${o}
        <div class="story-inline-actions">
          ${u}
          ${t}
        </div>
      </div>
    `,m=ct(e.previous_edition),b=P(e.background,"story-paragraph"),h=He(e.updates,e.background),w=P(e.notice,"notice-paragraph"),v=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"",g=new Set((Array.isArray(e.community_comments)?e.community_comments:[]).filter(S=>S&&typeof S=="object").map(S=>Pe(S.platform,S.excerpt))),$=De(e.community_comments,{heading:"\u793E\u7FA4\u98A8\u5411",ariaLabel:"\u793E\u7FA4\u98A8\u5411\uFF08\u539F\u6587\u7247\u6BB5\uFF09"}),A=De(e.followup_comments,{heading:"\u7DB2\u53CB\u71B1\u8A55",ariaLabel:"\u7DB2\u53CB\u71B1\u8A55\uFF08\u7E8C\u5831\u539F\u6587\u7247\u6BB5\uFF09",extraClass:"community-comments-panel--followup",excludeKeys:g});return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${d}
        ${m}
        ${b?`<div class="story-background">${b}</div>`:""}
        ${h}
        ${l}
        ${w?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${w}</aside>`:""}
        ${$}
        ${A}
        ${v}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${r}
        </section>
      </div>
    `}function wt(){if(!y.storyList)return;const e=typeof te=="function"?te():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:tt,n=Array.isArray(e.credits)&&e.credits.length?e.credits:nt,s=t.map((r,f)=>`<span class="pipeline-step">${c(r)}</span>${f<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),a=n.map(r=>r.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${c(r.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${c(r.name)}</strong>
              <span class="about-item-sub">${c(r.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${c(r.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${c(r.name)}</strong>
            <span class="about-item-sub">${c(r.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),p=typeof Te=="function"?Te():[],l=p.length?p.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${c(r.url)}" target="_blank" rel="noopener noreferrer" title="${c(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?z(r.tag,"badge"):""}
            <strong class="about-item-title">${c(r.name)}</strong>
          </div>
          <span class="about-item-url">${c(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';y.storyList.innerHTML=`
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
          <div class="about-cards-list">${l}</div>
        </section>
      </div>
    `,Fe()}function St(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const u=i.editionDateYYMMDD||ae();return{key:u,label:u,level:"day"}}const s=typeof ne=="function"?ne():"Asia/Taipei",a=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),p=Object.fromEntries(a.formatToParts(n).map(u=>[u.type,u.value])),l=Number(p.year),r=Number(p.month),f=Number(p.day),o=Ke[new Date(Date.UTC(l,r-1,f)).getUTCDay()]||"";if(t==="year")return{key:`${l}`,label:`${l} \u5E74`,level:"year"};if(t==="month")return{key:`${l}-${r}`,label:`${l} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const u=Math.ceil((f+new Date(Date.UTC(l,r-1,1)).getUTCDay())/7);return{key:`${l}-${r}-W${u}`,label:`${l} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${u} \u9031`,level:"week"}}return{key:`${l}-${r}-${f}`,label:`${l} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(f).padStart(2,"0")} \u65E5\uFF08${o}\uFF09`,level:"day"}}function At(){if(!y.storyList)return;if(!i.feedsLoaded){y.storyList.innerHTML=ie(5);return}const e=ke();if(!e.length){y.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',y.zoomHint&&(y.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(h=>h.weight>=n):e,a=!1;if(!s.length){const h=Math.max(...e.map(v=>v.weight)),w=new Set([...e].sort((v,g)=>g.weight-v.weight).slice(0,Math.min(3,t)).filter(v=>v.weight>=h*.85).map(v=>v.id));s=e.filter(v=>w.has(v.id)),a=!0}if(y.zoomHint){const h=t-s.length;n===0?y.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:a?y.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:y.zoomHint.textContent=h>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const p=s.length,l=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,l),f=p>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,o=e[t-1],u=typeof ne=="function"?ne():"Asia/Taipei",d=o?.timestamp?Q(new Intl.DateTimeFormat("en-CA",{timeZone:u,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(o.timestamp)).replace(/-/g,"/")):Q(i.editionDateYYMMDD||ae());let m="";const b=r.map(h=>{const w=St(h.timestamp,i.timelineZoom),v=w.key!==m?(m=w.key,`<div class="chronicle-stamp chronicle-stamp--${w.level}" role="heading" aria-level="3">${c(w.label)}</div>`):"",g=[`chronicle-item--tier-${h.tier}`,h.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",h.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),$=[];h.inTopic&&$.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),h.isNewStage?$.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):h.updateCount>0&&$.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),h.outletCount>=3&&$.push(`<span class="chronicle-cue">${h.outletCount}\u6E90</span>`);const A=h.inTopic&&h.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${h.topicTitle}\uFF08\u6B0A\u91CD ${h.weight}\uFF09`:`${h.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${h.weight}\uFF09`;return`
          ${v}
          <div class="chronicle-item ${g}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${c(M(h.timestamp))}</span>
              ${z(h.category,"chronicle-cat-pill")}
              ${$.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${c(h.id)}" title="${c(A)}">${c(h.title)}</button>
          </div>
        `}).join("");y.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${b}
        ${f?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${c(d)}</div>
      </div>
    `,de()}function kt(e,t=[]){const n=[],s=new Map,a=f=>{for(const o of f){if(!o||!o.url)continue;const u=typeof be=="function"?be(o.url):String(o.url).replace(/\/+$/,"").toLowerCase();if(!u)continue;const d=s.get(u);if(d){(!d.title||d.title===d.url)&&o.title&&o.title!==o.url&&(d.title=o.title),(!d.publisherId&&o.publisherId||d.source==="\u65B0\u805E\u4F86\u6E90"&&o.source!=="\u65B0\u805E\u4F86\u6E90")&&(d.publisherId=o.publisherId||d.publisherId,d.source=o.source||d.source),!d.publishedAt&&o.publishedAt&&(d.publishedAt=o.publishedAt),!d.image&&o.image&&(d.image=o.image);continue}const m={...o};s.set(u,m),n.push(m)}};if(a(Z(e)),Array.isArray(t))for(const f of t)f&&typeof f=="object"&&a(Z(f));if(n.length)return n;const p=Array.isArray(e.recent_titles)?e.recent_titles.map(f=>String(f||"").trim()).filter(Boolean):[],l=Array.isArray(e.sources)?e.sources.map(f=>String(f||"").trim()).filter(Boolean):[],r=Array.isArray(e.publisher_ids)?e.publisher_ids.map(f=>String(f||"").trim()).filter(Boolean):[];return p.map((f,o)=>{const u=r[o]||l[o]||l[0]||"",d=typeof se=="function"?se(u,"",f):{id:"",displayName:u||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:d.id||r[o]||"",source:d.displayName||u||"\u5A92\u9AD4\u4F86\u6E90",title:f,url:"",publishedAt:""}})}function Re(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${c(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),a=Array.isArray(n?.points)?n.points.map(f=>String(f||"").trim()).filter(Boolean):[],p=s&&typeof U=="function"?U(s):"tone-0",l=s?`<div class="topic-perspective-actor"><span class="soft-pill ${p}">${c(s)}</span></div>`:"",r=a.length?a.map(f=>`<p class="topic-para">${c(f)}</p>`).join(""):"";return!l&&!r?"":`
                <div class="topic-perspective-row">
                  ${l}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function Ct(e){const t=P(e,"topic-para");return t?t.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function xt(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>{const n=Ct(t);return n?`<div class="topic-reflection-item">${n}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function Tt(){if(!y.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){y.storyList.innerHTML=ie(4);return}const e=Ae();if(!e.length){const r=!ue();y.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=e.findIndex((f,o)=>String(f.id||`topic-${o}`)===i.expandedTopicId);r>=t&&(t=r+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,a=n.map((r,f)=>{const o=String(r.id||`topic-${f}`),u=Number(r.report_count??r.hit_count??1),d=i.expandedTopicId===o,m=M(r.updated_at||r.created_at),b=`<time class="story-time">${c(m)}</time><span class="story-gradient-tag">${u} \u5247</span>`,h=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,o,"\u8B70\u984C",b):"";return`
          <button
            type="button"
            class="poker-topic-card ${d?"is-selected":""}"
            data-toggle-topic="${c(o)}"
            aria-expanded="${d?"true":"false"}"
          >
            ${h}
          </button>
        `}).join(""),p=e.find((r,f)=>String(r.id||`topic-${f}`)===i.expandedTopicId);let l="";if(p){const r=J(p),f=p.issue_title||p.title||"\u672A\u547D\u540D\u8B70\u984C",o=p.summary||p.context||p.latest_observation||"",u=Number(p.report_count??p.hit_count??1),d=et(p),m=d?.fp&&(i.detailCache.get(d.fp)||(i.articles||[]).find(T=>String(T?.fp||"")===d.fp))||null,b=[String(p.edition_fp||p.article_fp||"").trim(),...Array.isArray(p.source_fps)?p.source_fps.map(T=>String(T||"").trim()):[]].filter(Boolean),h=[],w=new Set,v=T=>{if(!T||typeof T!="object")return;const E=String(T.fp||"").trim();E&&w.has(E)||(E&&w.add(E),h.push(T))};v(m);for(const T of b){const E=i.detailCache.get(T)||(i.articles||[]).find(N=>typeof ve=="function"?ve(N,T):String(N?.fp||"").trim()===T)||null;v(E)}const g=kt(p,h),$=p.perspectives??p.stances??p.viewpoints??null,A=Xe($),S=m?.perspectives?$e(m.perspectives):[],x=[],C=new Map;for(const T of[...A,...S]){const E=String(T?.actor||"").trim(),N=Array.isArray(T?.points)?T.points.map(B=>String(B||"").trim()).filter(Boolean):[];if(!(!E&&!N.length))if(E&&C.has(E)){const B=C.get(E);for(const V of N)B.points.includes(V)||B.points.push(V)}else{const B={actor:E,points:[...new Set(N)]};x.push(B),E&&C.set(E,B)}}const L=String(m?.background||"").trim(),I=L?P(L,"story-paragraph"):"",k=m?.updates?He(m.updates,L):"",H=Array.isArray(p.reflection)?p.reflection:[],he=g.length?`<div class="related-report-list">${g.map(T=>me(T)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',G=re(p.updated_at||p.created_at);l=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${c(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${u} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${G?` datetime="${c(G)}"`:""} itemprop="datePublished">${c(M(p.updated_at||p.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${c(f)}</h1>
          ${pe(r)}
          ${o?`<div class="story-background" itemprop="articleBody">${P(o,"story-paragraph")}</div>`:""}
          ${lt(d)}
          <div class="story-expanded-body topic-expanded-body">
            ${I?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${I}</div>${k}</section>`:""}
            ${Re(x,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${xt(H)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${g.length}\uFF09</span>
              ${he}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${c(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return y.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${a}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${l}
    `,n}function Mt(e,t=[]){const n=[...Array.isArray(t)?t:[],...Qe(e)];if(!n.length)return"";const s=new Set,a=[];for(const l of n){const r=String(l.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),a.push(l))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${a.slice(0,4).map(l=>me({publisherId:l.publisherId||l.publisher_id||"",source:l.source||"\u76F8\u95DC\u5A92\u9AD4",title:l.title,url:l.url})).join("")}</div>`}function ie(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function Lt(e,t){const n=ye(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",a=M(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${c(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${c(t)}">
          ${z(n,"digest-cat-pill")}
          <span class="digest-row-title">${c(s)}</span>
          ${a?`<time class="digest-row-time story-time">${c(a)}</time>`:""}
        </button>
      </div>
    `}function je(e,t,{expanded:n=!1}={}){const s=typeof ee=="function"?ee(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${c(t)}"
        ${s?`data-share-file="${c(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${c(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function re(e){const t=String(e||"").trim();if(!t)return"";const n=new Date(t);return Number.isNaN(n.getTime())?"":n.toISOString()}function Et(e,t){const n=ye(e),s=Z(e).length,a=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",p=X(e.background),l=M(e.published_at),r=re(e.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${c(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${c(t)}">
          <div class="edition-card-meta">
            ${z(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${l?`<time class="edition-card-time story-time"${r?` datetime="${c(r)}"`:""}>${c(l)}</time>`:""}
          </div>
          <span class="edition-card-title">${c(a)}</span>
          ${p?`<span class="edition-card-lead">${c(p)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${je(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${c(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function fe(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function ge(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>fe(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&fe(t)},{once:!0}),t.complete&&t.naturalWidth===0&&fe(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Oe(e,t,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${c(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${c(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u9000\u51FA\u95B1\u8B80</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${c(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function ze(e,t,n="",s=""){const a=W(e),p=window.TonerApp?.renderCoverSlotHtml,l=window.TonerApp?.renderExternalRelatedMediaHtml,r=je(e,t,{expanded:!0});if(a==="digest"){const A=e.background||e.digest||e.summary||"",S=we(e),x=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,C=typeof l=="function"?l(e):"",L=P(A,"story-paragraph"),I=pe(J(e)),k=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,H=`
        <div class="story-tag-actions-row">
          ${I}
          <div class="story-inline-actions">
            ${k}
            ${r}
          </div>
        </div>
      `,he=M(e.published_at),G=re(e.published_at),T=`<time class="story-time"${G?` datetime="${c(G)}"`:""} itemprop="datePublished">${c(he)}</time>`,E=typeof p=="function"?p(e,t,"\u9078\u8B80",T,{headingTag:"h1",itemprop:"headline"}):"",N=[];x&&!x.isPrimarySource&&S&&O(S.url)&&N.push({publisherId:S.publisherId||"",source:S.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:S.url});const B=Mt(e,N),V=!C&&S&&O(S.url),Bt=J(e).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${c(t)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${E}
          <div class="story-tag-actions-row${Bt?"":" is-tags-empty"}">
            ${I}
            <div class="story-inline-actions">
              ${k}
              ${r}
            </div>
          </div>
          ${L?`<div class="story-background story-digest-body" itemprop="articleBody">${L}</div>`:""}
          ${V||C||B?`
            <div class="story-footer--digest">
              ${V?at(S.url,S.publisher):""}
              ${C}
              ${B}
            </div>
          `:""}
          ${Oe(t,n,s,r)}
        </article>
      `}const f=i.detailLoadingFp===t&&!i.detailCache.has(t),o=i.detailCache.has(t)?i.detailCache.get(t):e,u=!!i.editionDetailExpanded,d=Z(o).length,m=X(o.background),b=M(o.published_at),h=re(o.published_at),w=`<time class="story-time"${h?` datetime="${c(h)}"`:""} itemprop="datePublished">${c(b)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,v=typeof p=="function"?p(o,t,"",w,{headingTag:"h1",itemprop:"headline"}):"";let g="";f?g=`
        ${m?`<p class="story-lead" itemprop="articleBody">${c(m)}</p>`:""}
        ${vt()}
      `:u?g=$t(o,r):m&&(g=`<p class="story-lead" itemprop="articleBody">${c(m)}</p>`);const $=i.highlightedFp===t;return`
      <article class="story-card list-active-card ${u&&!f?"is-expanded":""} ${$?"is-share-target":""} is-hydrating-in" data-fp="${c(t)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${v}
        ${g}
        ${Oe(t,n,s,r)}
      </article>
    `}function j(e,t,n,s){let a=document.querySelector(e);!a&&s&&(a=document.createElement("meta"),a.setAttribute(t,n),document.head.appendChild(a)),a&&a.setAttribute("content",String(s||""))}function _t(){const e=typeof te=="function"?te():i.siteConfig?.brand||{},t=String(e?.name||"Public News Excerpt Reader").trim(),n=String(e?.description||"").trim();let s="",a="",p=!1;if(i.view==="live"&&i.activeItemFp){const o=i.activeItemFp,u=i.detailCache.get(o)||(i.articles||[]).find((d,m)=>String(d?.fp||`item-${m}`)===o)||null;u&&u.title&&(s=String(u.title).trim(),a=X(u.background||u.digest||u.summary||"")||n,p=!0)}else if(i.view==="topics"&&i.expandedTopicId){const o=(i.topics||[]).find((u,d)=>String(u?.id||`topic-${d}`)===i.expandedTopicId);o&&(s=String(o.issue_title||o.title||"").trim(),a=X(o.summary||o.context||o.latest_observation||"")||n,p=!!s)}const l=y.introDashboard||document.getElementById("intro-dashboard"),r=y.introWeatherBlock||document.getElementById("intro-weather-block"),f=y.introEmergencyBlock||document.getElementById("intro-emergency-block");r&&r.setAttribute("role","complementary"),f&&f.setAttribute("role","complementary"),p&&s?(document.title=`${s}\uFF5C${t}`,document.documentElement.setAttribute("data-reader-article","true"),l&&l.setAttribute("role","complementary"),j('meta[property="og:type"]',"property","og:type","article"),j('meta[property="og:title"]',"property","og:title",s),a&&(j('meta[property="og:description"]',"property","og:description",a),j('meta[name="description"]',"name","description",a))):(document.title=t,document.documentElement.removeAttribute("data-reader-article"),l&&l.removeAttribute("role"),j('meta[property="og:type"]',"property","og:type","website"),j('meta[property="og:title"]',"property","og:title",t),n&&(j('meta[property="og:description"]',"property","og:description",n),j('meta[name="description"]',"name","description",n)))}function q(){if(!y.storyList)return;if(st(),_t(),y.editionHeading&&(y.editionHeading.textContent=Ze[i.view]||"\u65B0\u805E"),y.editionDate&&(y.editionDate.textContent=i.editionDateYYMMDD?Q(i.editionDateYYMMDD):Q(ae())),i.view==="about")return wt();if(i.view==="timeline")return At();if(i.view==="topics"){const d=Tt()||[];ge(y.storyList),de();const m=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof m=="function"&&d.length){const b=new Map;d.forEach((v,g)=>{b.set(String(v.id||`topic-${g}`),v)});const h=v=>{const g=v?.getAttribute("data-toggle-topic")||"",$=b.get(g);!$||v.dataset.coverRequested==="1"||(v.dataset.coverRequested="1",m($,g).then(A=>{if(!A||Array.isArray(A)&&!A.length||i.view!=="topics")return;const S=v.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,A,"",{isHero:!1})}))},w=[...y.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){F=new IntersectionObserver((v,g)=>{for(const $ of v)$.isIntersecting&&(g.unobserve($.target),h($.target))},{rootMargin:"260px 0px",threshold:0});for(const v of w)F.observe(v)}else w.slice(0,8).forEach(h)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){y.storyList.innerHTML=ie(6);return}const e=Se();if(!e.length){const d=!ue();y.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const d=e.findIndex((m,b)=>String(m.fp||`item-${b}`)===t);d>=n&&(n=d+6,i.visibleStoryCount=n)}const s=e.slice(0,n),a=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,p=document.body.classList.contains("is-focus-reading-mode"),l=[];let r=[];const f=()=>{r.length&&(l.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${r.join("")}</div>`),r=[])},o=new Map;if(p&&t){const d=e.findIndex((m,b)=>String(m.fp||`item-${b}`)===t);if(d>=0){const m=e[d];o.set(t,m);const b=d>0?e[d-1]:null,h=d<e.length-1?e[d+1]:null,w=b?String(b.fp||`item-${d-1}`):"",v=h?String(h.fp||`item-${d+1}`):"";l.push(ze(m,t,w,v))}else l.push(ie(1))}else s.forEach((d,m)=>{const b=String(d.fp||`item-${m}`);if(o.set(b,d),i.activeItemFp===b){f();const h=m>0?e[m-1]:null,w=m<e.length-1?e[m+1]:null,v=h?String(h.fp||`item-${m-1}`):"",g=w?String(w.fp||`item-${m+1}`):"";l.push(ze(d,b,v,g));return}W(d)==="edition"?(f(),l.push(Et(d,b))):r.push(Lt(d,b))}),f(),a&&l.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');y.storyList.innerHTML=l.join(""),ge(y.storyList),de();const u=[...y.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&u.length){F=new IntersectionObserver((m,b)=>{for(const h of m){if(!h.isIntersecting)continue;b.unobserve(h.target);const w=h.target.getAttribute("data-fp")||"",v=o.get(w);v&&(W(v)==="edition"?Ee(v,w):_e(v,w))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const m of u){const b=m.getAttribute("data-fp")||"";b&&(m.classList.contains("edition-preview-card")?le.has(b)||F.observe(m):d<16&&!ce.has(b)&&(d+=1,F.observe(m)))}}if(t){const d=e.findIndex((g,$)=>String(g.fp||`item-${$}`)===t),m=d>=0?e[d]:null,b=m&&i.detailCache.has(t)?i.detailCache.get(t):m,h=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;b&&typeof h=="function"&&h(b,t).then(g=>{if(!g||Array.isArray(g)&&!g.length||i.activeItemFp!==t)return;const A=y.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");A&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(A,g,"",{isHero:!0})});const w=d>0?e[d-1]:null,v=d>=0&&d<e.length-1?e[d+1]:null;for(const[g,$]of[[v,d+1],[w,d-1]]){if(!g)continue;const A=String(g.fp||`item-${$}`);W(g)==="edition"?Ee(g,A):_e(g,A)}}}function It(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function oe(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function qe(){const e=y.introEmergencyBlock,t=y.introEmergencyList,n=y.introEmergencyMeta,s=y.introEmergencyToggle,a=y.introEmergencyControls,p=y.introEmergencyCats,l=y.introEmergencyExpiredToggle;if(!e||!t)return;const r=(typeof Y=="function"?Y():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){e.hidden=!0;return}e.hidden=!1;const f=String(r.source_name||"").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),oe(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const o=i.introEmergencyError;if(o){e.classList.remove("is-collapsed","is-clickable"),oe(e);const g=o.timestamp?M(o.timestamp):"";n&&(n.textContent=g?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${g}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),a&&(a.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${c(o.message||`${f||"\u793A\u8B66"} ${o.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${c(`[ERROR LOG] ${o.timestamp||""}
URL: ${o.url||""}
Detail: ${o.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],d=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],m=u.filter(g=>g.isExpired).length;if(!i.introEmergencyExpanded){const g=u.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",g),g?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):oe(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),a&&(a.hidden=!0),!d.length){n&&(n.textContent=m>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${m} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const $=d.length,S=((Number(i.introEmergencyTickerIdx)||0)%$+$)%$;i.introEmergencyTickerIdx=S;const x=d[S],C=x.summary||x.title||"";n&&(n.textContent=$>1?`\u751F\u6548\u4E2D ${$} \u5247 \xB7 ${S+1}/${$} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${$>1?"is-flipping":""}" data-ticker-index="${S}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${c(x.category)}</span>
            <p class="intro-emergency-ticker-summary">${c(C)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),oe(e);const b=i.introEmergencyShowExpired?u:d,h=[];for(const g of b){const $=String(g?.category||"").trim();$&&!h.includes($)&&h.push($)}i.introEmergencyCategory!=="all"&&!h.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const w=typeof Ce=="function"?Ce():d,v=i.introEmergencyUpdatedAt?M(i.introEmergencyUpdatedAt):"";if(n){const g=f?`${f} `:"",$=d.length?`${g}\u751F\u6548\u4E2D ${d.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=v?`${$} \xB7 \u66F4\u65B0 ${v}`:$}if(a){const g=u.length>0;if(a.hidden=!g,g){if(p){const $=[{value:"all",label:`\u5168\u90E8\uFF08${b.length}\uFF09`},...h.map(A=>({value:A,label:`${A}\uFF08${b.filter(S=>S.category===A).length}\uFF09`}))];p.innerHTML=$.map(A=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${c(A.value)}" aria-pressed="${i.introEmergencyCategory===A.value?"true":"false"}">${c(A.label)}</button>`).join("")}l&&(l.hidden=m===0,l.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),l.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${m}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!w.length){const g=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let $="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";g&&b.length>0?$="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&m>0&&($=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${m} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${c($)}</div>`;return}t.innerHTML=w.map(g=>{const $=g.updatedAt?`\u66F4\u65B0 ${M(g.updatedAt)}`:"",A=[g.author||g.source,$].filter(Boolean),S=g.effectiveStr||g.effective||"",x=g.expiresStr||g.expires||"",C=S&&x?`${S} \uFF5E ${x}`:S?`${S} \u8D77`:x?`\u81F3 ${x}`:"",L=g.cap_url||g.url||"",k=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(L)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",H=L&&O(L)?`<a class="intro-emergency-link" href="${c(L)}" target="_blank" rel="noopener noreferrer">${k}</a>`:"";return`
          <div class="intro-emergency-item ${g.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${c(g.category)}</span>
              ${g.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${c(A.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${c(g.title)}</h3>
            ${C?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${c(C)}</p>`:""}
            ${g.summary?`<p class="intro-emergency-summary">${c(g.summary)}</p>`:""}
            ${H}
          </div>
        `}).join("")}function Ue(){const e=y.introWeatherBlock||document.getElementById("intro-weather-block"),t=y.introWeatherGrid,n=y.introWeatherMeta,s=y.introWeatherNote;if(!t)return;const a=(typeof Y=="function"?Y():i.siteConfig)?.frontend?.weather||{},p=Array.isArray(a.locations)&&a.locations.length>0;if(a.enabled===!1||!p){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const l=String(a.region_label||(typeof Y=="function"?Y():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",r=String(a.source_label||"Open-Meteo").trim()||"Open-Meteo",f=String(a.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${l}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),o=i.introWeather;if(!o||!Array.isArray(o.days)||!o.days.length){if(n&&(n.textContent=`${r} \xB7 ${l}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(u,d)=>`
          <div class="intro-weather-day is-skeleton ${d===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${c(f)}</div>`;return}n&&(n.textContent=`${o.regionLabel||l} \xB7 ${o.source||r}`),s&&(o.summaryNote?(s.hidden=!1,s.textContent=o.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=o.days.slice(0,7).map(u=>{const d=Number.isFinite(Number(u.tempLow))&&Number.isFinite(Number(u.tempHigh))?`${u.tempLow}\xB0\u2013${u.tempHigh}\xB0`:"\u2014",m=Number.isFinite(Number(u.popMax))?`\u964D\u96E8 ${u.popMax}%`:"";return`
          <div class="intro-weather-day ${u.isToday?"is-today":""}">
            <span class="intro-weather-wd">${c(u.weekday||"")}</span>
            <span class="intro-weather-date">${c(u.dateLabel||u.date||"")}</span>
            ${It(u.icon)}
            <span class="intro-weather-cond">${c(u.condition||"")}</span>
            <span class="intro-weather-temp">${c(d)}</span>
            ${m?`<span class="intro-weather-pop">${c(m)}</span>`:""}
          </div>
        `}).join("")}function We(){const e=y.introSummaryBody,t=y.introSummaryMeta,n=y.introSummaryToggle,s=y.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const a=i.introSummary;if(!a){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const u=a.updated_at?` \xB7 ${M(a.updated_at)}`:"";t.textContent=`${a.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${u}`}const p=Array.isArray(a.highlights)?a.highlights:[],l=Array.isArray(a.full_sections)?a.full_sections:[],r=l.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const f=p.length?`<ul class="intro-summary-highlights">${p.slice(0,3).map(u=>`
          <li class="intro-summary-highlight-item">
            ${z(u.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${c(u.text||u.summary||"")}</span>
          </li>`).join("")}</ul>`:"",o=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${l.map(u=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${z(u.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${c(u.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${c(u.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${c(a.lead_summary||"")}</p>
      ${f}
      ${o}
    `}function Ye(){const e=y.introFocusList,t=y.introFocusMeta;if(!e)return;if(!i.introFocusLocked){if(t&&(t.textContent="\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),e.dataset.focusRenderKey==="skeleton")return;e.dataset.focusRenderKey="skeleton",e.innerHTML=Array.from({length:4},()=>`
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");return}const n=typeof xe=="function"?xe(4):[],s=n.length?`items:${n.map(l=>`${l.fp}|${l.title}|${l.category}|${l.outletCount}`).join("||")}`:"empty";if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u7CBE\u9078"),e.dataset.focusRenderKey===s)return;if(e.dataset.focusRenderKey=s,!n.length){R&&(R.disconnect(),R=null),e.innerHTML='<div class="intro-focus-empty">\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const a=window.TonerApp?.renderGradientCoverCardHtml,p=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(l=>{const r=l.sourceItem||l,f=l.publishedAt?M(l.publishedAt):"",o=[];f&&o.push(`<time class="story-time">${c(f)}</time>`),l.outletCount>0&&o.push(`<span class="story-gradient-tag">${l.outletCount} \u5247</span>`);const u=o.join(""),d=typeof a=="function"?a(r,l.fp,l.category||"\u7126\u9EDE",u):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${c(l.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${c(l.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${u}</div>
                </div>
                <div class="story-gradient-cover-title">${c(l.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${c(l.fp)}">
            ${d}
          </button>
        `}).join(""),ge(e),R&&(R.disconnect(),R=null),typeof p=="function"){const l=new Map;n.forEach(o=>{const u=String(o.fp||"").trim();u&&l.set(u,o)});const r=o=>{const u=o?.getAttribute("data-intro-focus-fp")||"",d=l.get(u);if(!d||o.dataset.coverRequested==="1")return;o.dataset.coverRequested="1";const m=d.sourceItem||d;p(m,u).then(b=>{if(!b||Array.isArray(b)&&!b.length)return;const h=o.querySelector(".story-gradient-cover");h&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(h,b,"",{isHero:!1})})},f=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&f.length){R=new IntersectionObserver((o,u)=>{for(const d of o)d.isIntersecting&&(u.unobserve(d.target),r(d.target))},{rootMargin:"280px 0px",threshold:0});for(const o of f)R.observe(o)}else f.forEach(r)}}function Ht(){qe(),Ue(),We(),Ye(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:rt,syncNavUI:ot,updateTabIndicator:Ie,renderDashboard:Fe,renderStories:q,renderIntroDashboard:Ht,renderIntroEmergencyBlock:qe,renderIntroWeatherBlock:Ue,renderIntroSummaryBlock:We,renderIntroFocusBlock:Ye})})();
