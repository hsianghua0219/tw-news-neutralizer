(()=>{const{VIEW_LABELS:Ze,WEEKDAY_LABELS:Ke,state:i,els:b,isCategoryEnabled:Ge,saveStoredPrefs:Ve,escapeHtml:o,formatParagraphsHtml:P,isSafeHttpUrl:O,getCategory:be,getSoftToneClass:U,getTags:J,getContentType:W,buildShortLead:X,formatTime:L,formatFullEditionDate:Q,getTaipeiTodayYYMMDD:ae,getResetAnchorInfo:Je,normalizeSourceUrlKey:ye,articleMatchesFp:ve,normalizeSources:Z,normalizeStructuredPerspectives:$e,parseTopicPerspectives:Xe,getDigestLink:we,getRelatedNewsLinks:Qe,findGeneratedEdition:et,getFilteredArticles:Se,getLongTermTopics:Ae,getTimelineNodes:ke,getFilteredEmergencyAlerts:xe,getIntroFocusItems:Ce,normalizeSafeArticleFile:ee,getSiteConfig:Y,getSiteBrand:te,getSiteTimezone:ne,getCoreRssPublishers:Te,resolvePublisherInfo:se,resolvePublisherDisplayName:Me}=window.TonerApp,Le=1024,tt=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],nt=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let I=null,D=null,F=null,R=null;const le=new Set,ce=new Set;function st(){D&&(D.disconnect(),D=null),F&&(F.disconnect(),F=null)}function de(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(D=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(D&&(D.disconnect(),D=null),it())},{rootMargin:"420px 0px",threshold:0}),D.observe(e))}function it(){if(i.view==="live"){const e=Se(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,q();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),q())});return}if(i.view==="topics"){const e=Ae(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,q());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=ke(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(l=>l.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,q();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(l=>{l>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),q())})}}function Ee(e,t){if(!e||!t||le.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;le.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function _e(e,t){if(!e||!t||ce.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;ce.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function z(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof U=="function"?U(n):"tone-0",t].filter(Boolean).join(" ")}">${o(n)}</span>`:""}function pe(e){return e.length?`<div class="tag-row">${e.map(t=>z(`#${t}`,"tag-chip")).join("")}</div>`:""}function Ie(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!b.navInner)return;I||(I=b.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),I.className="pub-tab-indicator",I.setAttribute("aria-hidden","true"),I.parentElement||b.navInner.appendChild(I));const n=b.viewButtons.find(p=>p.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),l=Math.max(16,Math.round(n.offsetWidth-20));if(t){I.classList.add("is-repositioning"),I.style.setProperty("--indicator-w",`${l}px`),I.style.setProperty("--indicator-x",`${s}px`),I.offsetWidth,I.classList.remove("is-repositioning");return}I.style.setProperty("--indicator-w",`${l}px`),I.style.setProperty("--indicator-x",`${s}px`)}function rt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of b.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),l=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",l?"true":"false")}Ve({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&q()}function ue(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function ot(){const e=i.view==="about",t=ue();for(const n of b.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");b.catAllButton&&(b.catAllButton.setAttribute("aria-pressed",t?"true":"false"),b.catAllButton.classList.toggle("is-active",t));for(const n of b.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),l=!t&&Ge(s);n.setAttribute("aria-pressed",l?"true":"false"),n.classList.toggle("is-active",l)}b.categoryBar&&(b.categoryBar.hidden=e),b.controlsWrap&&(b.controlsWrap.hidden=e),b.zoomBar&&(b.zoomBar.hidden=i.view!=="timeline");for(const n of b.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ie)}function at(e,t){if(!O(e))return"";const s=`\u8A2A\u554F${(typeof Me=="function"?Me(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${o(e)}" target="_blank" rel="noopener noreferrer">${o(s)}</a>`}function me(e){const t=O(e.url)?e.url:"",n=typeof se=="function"?se({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",l=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),p=n?.id||e.publisherId||s,r=`
      <span class="related-report-pub soft-pill ${typeof U=="function"?U(p):"tone-0"}" title="${o(s)}">${o(s)}</span>
      <span class="related-report-title">${o(l)}</span>
    `;return t?`
        <a class="related-report-item" href="${o(t)}" target="_blank" rel="noopener noreferrer" title="${o(`${s}\uFF1A${l}`)}">
          ${r}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${o(`${s}\uFF1A${l}`)}">
        ${r}
      </div>
    `}function lt(e){if(!e||!e.fp)return"";const t=typeof ee=="function"?ee(e.articleFile||e.article_file||""):"";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${o(e.fp)}" data-open-edition-fp="${o(e.fp)}"${t?` data-open-edition-file="${o(t)}"`:""} title="${o(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${o(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ct(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(g=>String(g?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),l=String(e.article_file||n?.article_file||"").trim(),p=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(l)&&!l.includes("..")?l:"",c=e.published_at?L(e.published_at):"",r=c?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${c}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${o(t)}" data-open-edition-fp="${o(t)}"${p?` data-open-edition-file="${o(p)}"`:""} title="${o(s)}">
          <span class="topic-edition-badge">${o(r)}</span>
          <span class="topic-edition-title">${o(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function He(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(p=>{if(!p||typeof p!="object")return!1;const c=String(p.note||p.update_note||"").trim();return c?!n.includes(c):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(p=>{const c=String(p.note||p.update_note||"").trim(),r=p.updated_at||p.at||"",g=r?L(r):"",a=g?`\u5F8C\u7E8C\u9032\u5C55\u30FB${g}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${o(a)}</span></div>
            <div class="topic-perspective-content">${P(c,"topic-para")||`<p class="topic-para">${o(c)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}const Be=100,dt=40,pt=new Set(["youtube","ptt","plurk","bahamut","dcard","threads"]),Ne=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.ptt.cc","ptt.cc","www.plurk.com","plurk.com","forum.gamer.com.tw","www.dcard.tw","dcard.tw","www.threads.net","threads.net","www.threads.com","threads.com"]),ut={youtube:{fallbackLabel:"YouTube",pillClass:"tone-2"},ptt:{fallbackLabel:"PTT",pillClass:"tone-1"},plurk:{fallbackLabel:"Plurk \u5657\u6D6A",pillClass:"tone-3"},bahamut:{fallbackLabel:"\u5DF4\u54C8\u59C6\u7279",pillClass:"tone-4"},dcard:{fallbackLabel:"Dcard",pillClass:"tone-5"},threads:{fallbackLabel:"Threads",pillClass:"tone-6"}},mt=/^\/f\/[A-Za-z0-9_]+\/p\/\d{6,12}(?:#b\d+)?$/,ft=/^\/(?:@[A-Za-z0-9._]{1,32}\/post\/[A-Za-z0-9_-]{6,32}|t\/[A-Za-z0-9_-]{6,32})\/?$/,gt=/^(?!localhost$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/,ht=/^\d{1,3}(?:\.\d{1,3}){3}$/;function bt(e,t="",n=""){if(!O(e))return!1;try{const s=new URL(String(e).trim());if(s.protocol!=="https:"||s.username||s.password)return!1;const l=s.hostname.toLowerCase();return t==="dcard"&&String(n||"").startsWith("Dcard \u8F49\u5F15")&&!Ne.has(l)?!(!l||ht.test(l)||!gt.test(l)||l.includes("bing.com")||l.includes("docomo.ne.jp")):!(!Ne.has(l)||t==="ptt"&&!s.pathname.startsWith("/bbs/")||t==="plurk"&&!s.pathname.startsWith("/p/")||t==="bahamut"&&(l!=="forum.gamer.com.tw"||!s.pathname.startsWith("/C.php"))||t==="dcard"&&!mt.test(s.pathname+(s.hash||""))||t==="threads"&&!ft.test(s.pathname))}catch{return!1}}function Pe(e,t){return`${String(e||"").trim().toLowerCase()}:${String(t||"").replace(/\s+/g," ").trim().slice(0,32)}`}function De(e,t={}){if(!Array.isArray(e)||!e.length)return"";const n=String(t.heading||"\u793E\u7FA4\u98A8\u5411").trim()||"\u793E\u7FA4\u98A8\u5411",s=String(t.ariaLabel||`${n}\uFF08\u539F\u6587\u7247\u6BB5\uFF09`).trim(),l=t.extraClass?` ${String(t.extraClass).trim()}`:"",p=t.excludeKeys instanceof Set?t.excludeKeys:new Set,c=[],r=new Set(p);for(const a of e){if(!a||typeof a!="object")continue;const u=String(a.platform||"").trim().toLowerCase();if(!pt.has(u))continue;const d=ut[u]||{fallbackLabel:"\u793E\u7FA4",pillClass:"tone-1"},f=String(a.source_label||d.fallbackLabel).trim().slice(0,28),y=String(a.url||"").trim();if(!bt(y,u,f))continue;let m=String(a.excerpt||"").replace(/\s+/g," ").trim();if(!m)continue;let S=!!a.truncated;m.length>Be&&(m=m.slice(0,Be).trimEnd(),S=!0);const v=Pe(u,m);if(r.has(v))continue;r.add(v);const h=String(a.author||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/\s+/g," ").trim().replace(/[:：]+$/,"").trim().slice(0,36),$=String(a.title||"").replace(/\s+/g," ").trim().slice(0,80);if(c.push({platform:u,pillClass:d.pillClass,sourceLabel:f,author:h,excerpt:m,truncated:S,url:y,title:$}),c.length>=dt)break}if(!c.length)return"";const g=c.map(a=>{const u=a.truncated?`<a class="community-comment-ellipsis" href="${o(a.url)}" target="_blank" rel="noopener noreferrer" title="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u9EDE\u64CA\u524D\u5F80\u539F\u7AD9\u67E5\u770B\u5B8C\u6574\u7559\u8A00" aria-label="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u524D\u5F80\u539F\u7AD9\u67E5\u770B">\u2026</a>`:"",d=a.author?`<strong class="community-comment-author">${o(a.author)}\uFF1A</strong>`:"",f=a.title?`${a.sourceLabel}\uFF5C${a.title}`:a.sourceLabel;return`
          <li class="community-comment-item">
            <div class="community-comment-meta">
              <span class="soft-pill ${a.pillClass} community-comment-source" title="${o(f)}">${o(a.sourceLabel)}</span>
              <a class="community-comment-origin" href="${o(a.url)}" target="_blank" rel="noopener noreferrer" title="${o(f)}">\u67E5\u770B\u539F\u6587 \u2197</a>
            </div>
            <p class="community-comment-text">${d}${o(a.excerpt)}${u}</p>
          </li>
        `}).join("");return`
      <section class="community-comments-panel${l}" aria-label="${o(s)}">
        <div class="community-comments-head">
          <h4 class="detail-subheading community-comments-heading">${o(n)}\uFF08${c.length}\uFF09</h4>
        </div>
        <ul class="community-comments-list">${g}</ul>
      </section>
    `}function K(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function yt(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Fe(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),l=document.getElementById("metric-monthly-tokens"),p=document.getElementById("metric-monthly-note"),c=yt();if(!e&&!c)return;const r=i.systemStatus,g=Je(Date.now(),r?.daily_reset_hour??r?.quota_reset_hour??0);if(e)if(!r)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${g.resetLabel}`),l&&(l.textContent="0 tokens"),p&&(p.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${g.resetLabel}`);else{const a=r.latest_edition||{},u=Number.isFinite(Number(r.edition_total_count))?Number(r.edition_total_count):(i.articles||[]).filter(A=>A&&W(A)==="edition").length,d=Date.now()-864e5;let f=0,y=0;for(const A of i.articles||[]){if(!A)continue;const H=new Date(A.published_at||"").getTime();(!Number.isFinite(H)||H>=d)&&(W(A)==="edition"?f+=1:y+=1)}const m=Array.isArray(r.recent_editions)?r.recent_editions:[],S=A=>String(A?.cycle_date||A?.date||"").trim(),v=S(r.latest_edition),h=m.filter(A=>A&&S(A)===g.cycleYYMMDD),$=h.reduce((A,H)=>A+Number(H.total_tokens||0),0),x=r.daily_usage&&typeof r.daily_usage=="object"?r.daily_usage[g.cycleYYMMDD]:void 0,w=x!==void 0&&Number.isFinite(Number(x))?Math.max(Number(x),$):h.length?$:v&&v!==g.cycleYYMMDD?0:Number(r.total_usage?.total_tokens||0),T=m.filter(A=>A&&S(A).startsWith(`${g.cycleYM}/`)),M=T.reduce((A,H)=>A+Number(H.total_tokens||0),0),k=r.monthly_usage&&typeof r.monthly_usage=="object"?r.monthly_usage[g.cycleYM]:void 0,C=k!==void 0&&Number.isFinite(Number(k))?Math.max(Number(k),M):T.length?M:v&&!v.startsWith(`${g.cycleYM}/`)?0:Number(r.total_usage?.total_tokens||0);if(e.textContent=`${u} \u7BC7`,t&&(t.textContent=`${f} / ${y}`),n&&(n.textContent=`${Number(w||0).toLocaleString()} tokens`),s){const A=r.updated_at||a.generated_at;s.textContent=A?`\u672C\u65E5\u7528\u91CF\uFF08${g.resetLabel}\uFF09\xB7 ${L(A)}`:`\u672C\u65E5\u7528\u91CF\uFF08${g.resetLabel}\uFF09`}l&&(l.textContent=`${Number(C||0).toLocaleString()} tokens`),p&&(p.textContent=`\u672C\u6708\u7528\u91CF\uFF08${g.cycleYM} \xB7 ${g.resetLabel}\uFF09`)}if(c){const a=r?.storage||{},d=String(a.mode||"").trim().toLowerCase()==="local_json",f=i.githubMeta,y=Number(a.quota_mb??a.total_mb??r?.repo_quota_mb??Le),m=Number.isFinite(y)&&y>0?y:Le,S=f&&typeof f.usedMb=="number"&&Number.isFinite(f.usedMb)?f.usedMb:Number(a.used_mb??r?.repo_used_mb??NaN);if(Number.isFinite(S)&&S>=0){const M=Math.min(m,S),k=Math.max(0,m-M),C=Math.min(100,Math.max(0,M/m*100));c.sourceEl.textContent=f?.fullName?`GitHub \xB7 ${f.fullName}`:d?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${K(M)}\uFF08${C.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${K(k)}\uFF08\u57FA\u6E96 ${K(m)}\uFF09`,c.fillEl.style.width=`${C.toFixed(1)}%`,c.trackEl.setAttribute("aria-valuenow",C.toFixed(1))}else c.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:d?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",c.figuresEl.textContent=d?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${K(m)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${K(m)}\uFF09`,c.fillEl.style.width="0%",c.trackEl.setAttribute("aria-valuenow","0");const v=r?.updated_at||r?.latest_edition?.generated_at||f?.pushedAt||f?.updatedAt,h=v?L(v):"\u2014",$=r?.last_github_sync_at||f?.pushedAt||"",x=$?L($):"\u5F85\u6BCF\u65E5\u540C\u6B65",w=String(a.retention_policy||r?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),T=String(r?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d||!i.githubRepo&&!f&&!r?.last_github_sync_at?c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${h} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${w}`:c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${h} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${x} \xB7 \u4FDD\u7559\uFF1A${w} \xB7 \u914D\u984D\uFF1A${T}`}}function Nt(e,t){const n=o(e?.label||t),s=Array.isArray(e?.points)?e.points.map(p=>String(p||"").trim()).filter(Boolean):[],l=s.length?`<ul>${s.map(p=>`<li>${P(p,"side-point-para")||o(p)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${l}</div>`}function vt(){return`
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
    `}function $t(e,t=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let s=Z(e);const l=we(e);if(n&&!n.isPrimarySource&&l&&O(l.url)){const w=l.url.replace(/\/+$/,"").toLowerCase();s.some(M=>String(M.url||"").replace(/\/+$/,"").toLowerCase()===w)||(s=[{publisherId:l.publisherId||"",source:l.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:l.url},...s])}const p=$e(e.perspectives),c=Re(p,"\u89C0\u9EDE\u6574\u7406"),r=s.length?`<div class="related-report-list">${s.map(w=>me(w)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',g=J(e),a=pe(g),u=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,d=`
      <div class="story-tag-actions-row">
        ${a}
        <div class="story-inline-actions">
          ${u}
          ${t}
        </div>
      </div>
    `,f=ct(e.previous_edition),y=P(e.background,"story-paragraph"),m=He(e.updates,e.background),S=P(e.notice,"notice-paragraph"),v=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"",h=new Set((Array.isArray(e.community_comments)?e.community_comments:[]).filter(w=>w&&typeof w=="object").map(w=>Pe(w.platform,w.excerpt))),$=De(e.community_comments,{heading:"\u793E\u7FA4\u98A8\u5411",ariaLabel:"\u793E\u7FA4\u98A8\u5411\uFF08\u539F\u6587\u7247\u6BB5\uFF09"}),x=De(e.followup_comments,{heading:"\u7DB2\u53CB\u71B1\u8A55",ariaLabel:"\u7DB2\u53CB\u71B1\u8A55\uFF08\u7E8C\u5831\u539F\u6587\u7247\u6BB5\uFF09",extraClass:"community-comments-panel--followup",excludeKeys:h});return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${d}
        ${f}
        ${y?`<div class="story-background">${y}</div>`:""}
        ${m}
        ${c}
        ${S?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${S}</aside>`:""}
        ${$}
        ${x}
        ${v}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${r}
        </section>
      </div>
    `}function wt(){if(!b.storyList)return;const e=typeof te=="function"?te():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:tt,n=Array.isArray(e.credits)&&e.credits.length?e.credits:nt,s=t.map((r,g)=>`<span class="pipeline-step">${o(r)}</span>${g<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),l=n.map(r=>r.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${o(r.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${o(r.name)}</strong>
              <span class="about-item-sub">${o(r.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${o(r.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${o(r.name)}</strong>
            <span class="about-item-sub">${o(r.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),p=typeof Te=="function"?Te():[],c=p.length?p.map(r=>`
      <a class="about-item-card about-item-card--rss" href="${o(r.url)}" target="_blank" rel="noopener noreferrer" title="${o(`${r.name} \u2014 ${r.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${r.tag?z(r.tag,"badge"):""}
            <strong class="about-item-title">${o(r.name)}</strong>
          </div>
          <span class="about-item-url">${o(r.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';b.storyList.innerHTML=`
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
          <div class="about-cards-list">${l}</div>
        </section>

        <section id="about-media-rss-section" class="panel-card about-section">
          <h3 class="panel-title">\u539F\u59CB\u5A92\u9AD4 RSS \u6E05\u55AE</h3>
          <div class="about-cards-list">${c}</div>
        </section>
      </div>
    `,Fe()}function St(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const u=i.editionDateYYMMDD||ae();return{key:u,label:u,level:"day"}}const s=typeof ne=="function"?ne():"Asia/Taipei",l=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),p=Object.fromEntries(l.formatToParts(n).map(u=>[u.type,u.value])),c=Number(p.year),r=Number(p.month),g=Number(p.day),a=Ke[new Date(Date.UTC(c,r-1,g)).getUTCDay()]||"";if(t==="year")return{key:`${c}`,label:`${c} \u5E74`,level:"year"};if(t==="month")return{key:`${c}-${r}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const u=Math.ceil((g+new Date(Date.UTC(c,r-1,1)).getUTCDay())/7);return{key:`${c}-${r}-W${u}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708 \u7B2C ${u} \u9031`,level:"week"}}return{key:`${c}-${r}-${g}`,label:`${c} \u5E74 ${String(r).padStart(2,"0")} \u6708 ${String(g).padStart(2,"0")} \u65E5\uFF08${a}\uFF09`,level:"day"}}function At(){if(!b.storyList)return;if(!i.feedsLoaded){b.storyList.innerHTML=ie(5);return}const e=ke();if(!e.length){b.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',b.zoomHint&&(b.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(m=>m.weight>=n):e,l=!1;if(!s.length){const m=Math.max(...e.map(v=>v.weight)),S=new Set([...e].sort((v,h)=>h.weight-v.weight).slice(0,Math.min(3,t)).filter(v=>v.weight>=m*.85).map(v=>v.id));s=e.filter(v=>S.has(v.id)),l=!0}if(b.zoomHint){const m=t-s.length;n===0?b.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:l?b.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:b.zoomHint.textContent=m>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const p=s.length,c=Math.max(36,Number(i.visibleTimelineCount)||36),r=s.slice(0,c),g=p>r.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,a=e[t-1],u=typeof ne=="function"?ne():"Asia/Taipei",d=a?.timestamp?Q(new Intl.DateTimeFormat("en-CA",{timeZone:u,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(a.timestamp)).replace(/-/g,"/")):Q(i.editionDateYYMMDD||ae());let f="";const y=r.map(m=>{const S=St(m.timestamp,i.timelineZoom),v=S.key!==f?(f=S.key,`<div class="chronicle-stamp chronicle-stamp--${S.level}" role="heading" aria-level="3">${o(S.label)}</div>`):"",h=[`chronicle-item--tier-${m.tier}`,m.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",m.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),$=[];m.inTopic&&$.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),m.isNewStage?$.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):m.updateCount>0&&$.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),m.outletCount>=3&&$.push(`<span class="chronicle-cue">${m.outletCount}\u6E90</span>`);const x=m.inTopic&&m.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${m.topicTitle}\uFF08\u6B0A\u91CD ${m.weight}\uFF09`:`${m.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${m.weight}\uFF09`,w=[],T=k=>{const C=String(k||"").trim();return/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(C)&&!C.includes("..")?C:""};for(const k of Array.isArray(m.nextStages)?m.nextStages:[]){const C=T(k.articleFile),A=k.publishedAt?L(k.publishedAt):"";w.push(`
            <li class="chronicle-subitem chronicle-subitem--next">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${o(k.fp)}"${C?` data-jump-timeline-file="${o(C)}"`:""} title="${o(`\u8DF3\u8F49\u81F3\u65B0\u968E\u6BB5\u6642\u9593\u9EDE\uFF1A${k.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--next">\u65B0\u968E\u6BB5</span>
                ${A?`<span class="chronicle-sub-time">${o(A)}</span>`:""}
                <span class="chronicle-sub-title">${o(k.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2197</span>
              </button>
            </li>
          `)}for(const k of Array.isArray(m.updates)?m.updates:[]){const C=k.updatedAt?L(k.updatedAt):"",A=String(k.note||"").replace(/\s+/g," ").trim(),H=A.length>48?`${A.slice(0,48)}\u2026`:A;w.push(`
            <li class="chronicle-subitem chronicle-subitem--update">
              <button type="button" class="chronicle-sub-link" data-open-from-timeline="${o(m.id)}" title="${o(A)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--update">\u7E8C\u5831</span>
                ${C?`<span class="chronicle-sub-time">${o(C)}</span>`:""}
                <span class="chronicle-sub-title">${o(H)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2192</span>
              </button>
            </li>
          `)}if(m.previousEdition&&m.previousEdition.fp){const k=m.previousEdition,C=T(k.articleFile),A=k.publishedAt?L(k.publishedAt):"";w.push(`
            <li class="chronicle-subitem chronicle-subitem--prev">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${o(k.fp)}"${C?` data-jump-timeline-file="${o(C)}"`:""} title="${o(`\u8DF3\u8F49\u81F3\u539F\u4E8B\u4EF6\u6642\u9593\u9EDE\uFF1A${k.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--prev">\u539F\u4E8B\u4EF6</span>
                ${A?`<span class="chronicle-sub-time">${o(A)}</span>`:""}
                <span class="chronicle-sub-title">${o(k.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2198</span>
              </button>
            </li>
          `)}const M=w.length?`<ul class="chronicle-sublist" aria-label="\u95DC\u806F\u6642\u9593\u9EDE\u8207\u7E8C\u5831">${w.join("")}</ul>`:"";return`
          ${v}
          <div class="chronicle-node-group">
            <div class="chronicle-item ${h}" data-timeline-node-fp="${o(m.id)}">
              <div class="chronicle-meta-inline">
                <span class="chronicle-time">${o(L(m.timestamp))}</span>
                ${z(m.category,"chronicle-cat-pill")}
                ${$.join("")}
              </div>
              <button type="button" class="chronicle-link" data-open-from-timeline="${o(m.id)}" title="${o(x)}">${o(m.title)}</button>
            </div>
            ${M}
          </div>
        `}).join("");b.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${y}
        ${g?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${o(d)}</div>
      </div>
    `,de()}function kt(e,t=[]){const n=[],s=new Map,l=g=>{for(const a of g){if(!a||!a.url)continue;const u=typeof ye=="function"?ye(a.url):String(a.url).replace(/\/+$/,"").toLowerCase();if(!u)continue;const d=s.get(u);if(d){(!d.title||d.title===d.url)&&a.title&&a.title!==a.url&&(d.title=a.title),(!d.publisherId&&a.publisherId||d.source==="\u65B0\u805E\u4F86\u6E90"&&a.source!=="\u65B0\u805E\u4F86\u6E90")&&(d.publisherId=a.publisherId||d.publisherId,d.source=a.source||d.source),!d.publishedAt&&a.publishedAt&&(d.publishedAt=a.publishedAt),!d.image&&a.image&&(d.image=a.image);continue}const f={...a};s.set(u,f),n.push(f)}};if(l(Z(e)),Array.isArray(t))for(const g of t)g&&typeof g=="object"&&l(Z(g));if(n.length)return n;const p=Array.isArray(e.recent_titles)?e.recent_titles.map(g=>String(g||"").trim()).filter(Boolean):[],c=Array.isArray(e.sources)?e.sources.map(g=>String(g||"").trim()).filter(Boolean):[],r=Array.isArray(e.publisher_ids)?e.publisher_ids.map(g=>String(g||"").trim()).filter(Boolean):[];return p.map((g,a)=>{const u=r[a]||c[a]||c[0]||"",d=typeof se=="function"?se(u,"",g):{id:"",displayName:u||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:d.id||r[a]||"",source:d.displayName||u||"\u5A92\u9AD4\u4F86\u6E90",title:g,url:"",publishedAt:""}})}function Re(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${o(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),l=Array.isArray(n?.points)?n.points.map(g=>String(g||"").trim()).filter(Boolean):[],p=s&&typeof U=="function"?U(s):"tone-0",c=s?`<div class="topic-perspective-actor"><span class="soft-pill ${p}">${o(s)}</span></div>`:"",r=l.length?l.map(g=>`<p class="topic-para">${o(g)}</p>`).join(""):"";return!c&&!r?"":`
                <div class="topic-perspective-row">
                  ${c}
                  ${r?`<div class="topic-perspective-content">${r}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function xt(e){const t=P(e,"topic-para");return t?t.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function Ct(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>{const n=xt(t);return n?`<div class="topic-reflection-item">${n}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function Tt(){if(!b.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){b.storyList.innerHTML=ie(4);return}const e=Ae();if(!e.length){const r=!ue();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${r?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const r=e.findIndex((g,a)=>String(g.id||`topic-${a}`)===i.expandedTopicId);r>=t&&(t=r+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,l=n.map((r,g)=>{const a=String(r.id||`topic-${g}`),u=Number(r.report_count??r.hit_count??1),d=i.expandedTopicId===a,f=L(r.updated_at||r.created_at),y=`<time class="story-time">${o(f)}</time><span class="story-gradient-tag">${u} \u5247</span>`,m=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(r,a,"\u8B70\u984C",y):"";return`
          <button
            type="button"
            class="poker-topic-card ${d?"is-selected":""}"
            data-toggle-topic="${o(a)}"
            aria-expanded="${d?"true":"false"}"
          >
            ${m}
          </button>
        `}).join(""),p=e.find((r,g)=>String(r.id||`topic-${g}`)===i.expandedTopicId);let c="";if(p){const r=J(p),g=p.issue_title||p.title||"\u672A\u547D\u540D\u8B70\u984C",a=p.summary||p.context||p.latest_observation||"",u=Number(p.report_count??p.hit_count??1),d=et(p),f=d?.fp&&(i.detailCache.get(d.fp)||(i.articles||[]).find(E=>String(E?.fp||"")===d.fp))||null,y=[String(p.edition_fp||p.article_fp||"").trim(),...Array.isArray(p.source_fps)?p.source_fps.map(E=>String(E||"").trim()):[]].filter(Boolean),m=[],S=new Set,v=E=>{if(!E||typeof E!="object")return;const _=String(E.fp||"").trim();_&&S.has(_)||(_&&S.add(_),m.push(E))};v(f);for(const E of y){const _=i.detailCache.get(E)||(i.articles||[]).find(N=>typeof ve=="function"?ve(N,E):String(N?.fp||"").trim()===E)||null;v(_)}const h=kt(p,m),$=p.perspectives??p.stances??p.viewpoints??null,x=Xe($),w=f?.perspectives?$e(f.perspectives):[],T=[],M=new Map;for(const E of[...x,...w]){const _=String(E?.actor||"").trim(),N=Array.isArray(E?.points)?E.points.map(B=>String(B||"").trim()).filter(Boolean):[];if(!(!_&&!N.length))if(_&&M.has(_)){const B=M.get(_);for(const V of N)B.points.includes(V)||B.points.push(V)}else{const B={actor:_,points:[...new Set(N)]};T.push(B),_&&M.set(_,B)}}const k=String(f?.background||"").trim(),C=k?P(k,"story-paragraph"):"",A=f?.updates?He(f.updates,k):"",H=Array.isArray(p.reflection)?p.reflection:[],he=h.length?`<div class="related-report-list">${h.map(E=>me(E)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',G=re(p.updated_at||p.created_at);c=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${o(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${u} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${G?` datetime="${o(G)}"`:""} itemprop="datePublished">${o(L(p.updated_at||p.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${o(g)}</h1>
          ${pe(r)}
          ${a?`<div class="story-background" itemprop="articleBody">${P(a,"story-paragraph")}</div>`:""}
          ${lt(d)}
          <div class="story-expanded-body topic-expanded-body">
            ${C?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${C}</div>${A}</section>`:""}
            ${Re(T,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${Ct(H)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${h.length}\uFF09</span>
              ${he}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${o(i.expandedTopicId)}" aria-expanded="true">
              <span>\u6536\u5408\u8B70\u984C\u6A94\u6848</span>
            </button>
          </div>
        </article>
      `}return b.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${l}
      </div>
      ${s?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${c}
    `,n}function Mt(e,t=[]){const n=[...Array.isArray(t)?t:[],...Qe(e)];if(!n.length)return"";const s=new Set,l=[];for(const c of n){const r=String(c.url||"").replace(/\/+$/,"").toLowerCase();r&&!s.has(r)&&(s.add(r),l.push(c))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${l.slice(0,4).map(c=>me({publisherId:c.publisherId||c.publisher_id||"",source:c.source||"\u76F8\u95DC\u5A92\u9AD4",title:c.title,url:c.url})).join("")}</div>`}function ie(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function Lt(e,t){const n=be(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",l=L(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${o(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${o(t)}">
          ${z(n,"digest-cat-pill")}
          <span class="digest-row-title">${o(s)}</span>
          ${l?`<time class="digest-row-time story-time">${o(l)}</time>`:""}
        </button>
      </div>
    `}function je(e,t,{expanded:n=!1}={}){const s=typeof ee=="function"?ee(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${o(t)}"
        ${s?`data-share-file="${o(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${o(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function re(e){const t=String(e||"").trim();if(!t)return"";const n=new Date(t);return Number.isNaN(n.getTime())?"":n.toISOString()}function Et(e,t){const n=be(e),s=Z(e).length,l=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",p=X(e.background),c=L(e.published_at),r=re(e.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${o(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${o(t)}">
          <div class="edition-card-meta">
            ${z(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${c?`<time class="edition-card-time story-time"${r?` datetime="${o(r)}"`:""}>${o(c)}</time>`:""}
          </div>
          <span class="edition-card-title">${o(l)}</span>
          ${p?`<span class="edition-card-lead">${o(p)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${je(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${o(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function fe(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function ge(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>fe(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&fe(t)},{once:!0}),t.complete&&t.naturalWidth===0&&fe(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Oe(e,t,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${o(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${o(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u9000\u51FA\u95B1\u8B80</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${o(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function ze(e,t,n="",s=""){const l=W(e),p=window.TonerApp?.renderCoverSlotHtml,c=window.TonerApp?.renderExternalRelatedMediaHtml,r=je(e,t,{expanded:!0});if(l==="digest"){const x=e.background||e.digest||e.summary||"",w=we(e),T=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,M=typeof c=="function"?c(e):"",k=P(x,"story-paragraph"),C=pe(J(e)),A=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,H=`
        <div class="story-tag-actions-row">
          ${C}
          <div class="story-inline-actions">
            ${A}
            ${r}
          </div>
        </div>
      `,he=L(e.published_at),G=re(e.published_at),E=`<time class="story-time"${G?` datetime="${o(G)}"`:""} itemprop="datePublished">${o(he)}</time>`,_=typeof p=="function"?p(e,t,"\u9078\u8B80",E,{headingTag:"h1",itemprop:"headline"}):"",N=[];T&&!T.isPrimarySource&&w&&O(w.url)&&N.push({publisherId:w.publisherId||"",source:w.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:w.url});const B=Mt(e,N),V=!M&&w&&O(w.url),Bt=J(e).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${o(t)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${_}
          <div class="story-tag-actions-row${Bt?"":" is-tags-empty"}">
            ${C}
            <div class="story-inline-actions">
              ${A}
              ${r}
            </div>
          </div>
          ${k?`<div class="story-background story-digest-body" itemprop="articleBody">${k}</div>`:""}
          ${V||M||B?`
            <div class="story-footer--digest">
              ${V?at(w.url,w.publisher):""}
              ${M}
              ${B}
            </div>
          `:""}
          ${Oe(t,n,s,r)}
        </article>
      `}const g=i.detailLoadingFp===t&&!i.detailCache.has(t),a=i.detailCache.has(t)?i.detailCache.get(t):e,u=!!i.editionDetailExpanded,d=Z(a).length,f=X(a.background),y=L(a.published_at),m=re(a.published_at),S=`<time class="story-time"${m?` datetime="${o(m)}"`:""} itemprop="datePublished">${o(y)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,v=typeof p=="function"?p(a,t,"",S,{headingTag:"h1",itemprop:"headline"}):"";let h="";g?h=`
        ${f?`<p class="story-lead" itemprop="articleBody">${o(f)}</p>`:""}
        ${vt()}
      `:u?h=$t(a,r):f&&(h=`<p class="story-lead" itemprop="articleBody">${o(f)}</p>`);const $=i.highlightedFp===t;return`
      <article class="story-card list-active-card ${u&&!g?"is-expanded":""} ${$?"is-share-target":""} is-hydrating-in" data-fp="${o(t)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${v}
        ${h}
        ${Oe(t,n,s,r)}
      </article>
    `}function j(e,t,n,s){let l=document.querySelector(e);!l&&s&&(l=document.createElement("meta"),l.setAttribute(t,n),document.head.appendChild(l)),l&&l.setAttribute("content",String(s||""))}function _t(){const e=typeof te=="function"?te():i.siteConfig?.brand||{},t=String(e?.name||"Public News Excerpt Reader").trim(),n=String(e?.description||"").trim();let s="",l="",p=!1;if(i.view==="live"&&i.activeItemFp){const a=i.activeItemFp,u=i.detailCache.get(a)||(i.articles||[]).find((d,f)=>String(d?.fp||`item-${f}`)===a)||null;u&&u.title&&(s=String(u.title).trim(),l=X(u.background||u.digest||u.summary||"")||n,p=!0)}else if(i.view==="topics"&&i.expandedTopicId){const a=(i.topics||[]).find((u,d)=>String(u?.id||`topic-${d}`)===i.expandedTopicId);a&&(s=String(a.issue_title||a.title||"").trim(),l=X(a.summary||a.context||a.latest_observation||"")||n,p=!!s)}const c=b.introDashboard||document.getElementById("intro-dashboard"),r=b.introWeatherBlock||document.getElementById("intro-weather-block"),g=b.introEmergencyBlock||document.getElementById("intro-emergency-block");r&&r.setAttribute("role","complementary"),g&&g.setAttribute("role","complementary"),p&&s?(document.title=`${s}\uFF5C${t}`,document.documentElement.setAttribute("data-reader-article","true"),c&&c.setAttribute("role","complementary"),j('meta[property="og:type"]',"property","og:type","article"),j('meta[property="og:title"]',"property","og:title",s),l&&(j('meta[property="og:description"]',"property","og:description",l),j('meta[name="description"]',"name","description",l))):(document.title=t,document.documentElement.removeAttribute("data-reader-article"),c&&c.removeAttribute("role"),j('meta[property="og:type"]',"property","og:type","website"),j('meta[property="og:title"]',"property","og:title",t),n&&(j('meta[property="og:description"]',"property","og:description",n),j('meta[name="description"]',"name","description",n)))}function q(){if(!b.storyList)return;if(st(),_t(),b.editionHeading&&(b.editionHeading.textContent=Ze[i.view]||"\u65B0\u805E"),b.editionDate&&(b.editionDate.textContent=i.editionDateYYMMDD?Q(i.editionDateYYMMDD):Q(ae())),i.view==="about")return wt();if(i.view==="timeline")return At();if(i.view==="topics"){const d=Tt()||[];ge(b.storyList),de();const f=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof f=="function"&&d.length){const y=new Map;d.forEach((v,h)=>{y.set(String(v.id||`topic-${h}`),v)});const m=v=>{const h=v?.getAttribute("data-toggle-topic")||"",$=y.get(h);!$||v.dataset.coverRequested==="1"||(v.dataset.coverRequested="1",f($,h).then(x=>{if(!x||Array.isArray(x)&&!x.length||i.view!=="topics")return;const w=v.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,x,"",{isHero:!1})}))},S=[...b.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){F=new IntersectionObserver((v,h)=>{for(const $ of v)$.isIntersecting&&(h.unobserve($.target),m($.target))},{rootMargin:"260px 0px",threshold:0});for(const v of S)F.observe(v)}else S.slice(0,8).forEach(m)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){b.storyList.innerHTML=ie(6);return}const e=Se();if(!e.length){const d=!ue();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const d=e.findIndex((f,y)=>String(f.fp||`item-${y}`)===t);d>=n&&(n=d+6,i.visibleStoryCount=n)}const s=e.slice(0,n),l=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,p=document.body.classList.contains("is-focus-reading-mode"),c=[];let r=[];const g=()=>{r.length&&(c.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${r.join("")}</div>`),r=[])},a=new Map;if(p&&t){const d=e.findIndex((f,y)=>String(f.fp||`item-${y}`)===t);if(d>=0){const f=e[d];a.set(t,f);const y=d>0?e[d-1]:null,m=d<e.length-1?e[d+1]:null,S=y?String(y.fp||`item-${d-1}`):"",v=m?String(m.fp||`item-${d+1}`):"";c.push(ze(f,t,S,v))}else c.push(ie(1))}else s.forEach((d,f)=>{const y=String(d.fp||`item-${f}`);if(a.set(y,d),i.activeItemFp===y){g();const m=f>0?e[f-1]:null,S=f<e.length-1?e[f+1]:null,v=m?String(m.fp||`item-${f-1}`):"",h=S?String(S.fp||`item-${f+1}`):"";c.push(ze(d,y,v,h));return}W(d)==="edition"?(g(),c.push(Et(d,y))):r.push(Lt(d,y))}),g(),l&&c.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');b.storyList.innerHTML=c.join(""),ge(b.storyList),de();const u=[...b.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&u.length){F=new IntersectionObserver((f,y)=>{for(const m of f){if(!m.isIntersecting)continue;y.unobserve(m.target);const S=m.target.getAttribute("data-fp")||"",v=a.get(S);v&&(W(v)==="edition"?Ee(v,S):_e(v,S))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const f of u){const y=f.getAttribute("data-fp")||"";y&&(f.classList.contains("edition-preview-card")?le.has(y)||F.observe(f):d<16&&!ce.has(y)&&(d+=1,F.observe(f)))}}if(t){const d=e.findIndex((h,$)=>String(h.fp||`item-${$}`)===t),f=d>=0?e[d]:null,y=f&&i.detailCache.has(t)?i.detailCache.get(t):f,m=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;y&&typeof m=="function"&&m(y,t).then(h=>{if(!h||Array.isArray(h)&&!h.length||i.activeItemFp!==t)return;const x=b.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");x&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(x,h,"",{isHero:!0})});const S=d>0?e[d-1]:null,v=d>=0&&d<e.length-1?e[d+1]:null;for(const[h,$]of[[v,d+1],[S,d-1]]){if(!h)continue;const x=String(h.fp||`item-${$}`);W(h)==="edition"?Ee(h,x):_e(h,x)}}}function It(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function oe(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function qe(){const e=b.introEmergencyBlock,t=b.introEmergencyList,n=b.introEmergencyMeta,s=b.introEmergencyToggle,l=b.introEmergencyControls,p=b.introEmergencyCats,c=b.introEmergencyExpiredToggle;if(!e||!t)return;const r=(typeof Y=="function"?Y():i.siteConfig)?.frontend?.alerts||{};if(r.enabled===!1){e.hidden=!0;return}e.hidden=!1;const g=String(r.source_name||"").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),oe(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),l&&(l.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const a=i.introEmergencyError;if(a){e.classList.remove("is-collapsed","is-clickable"),oe(e);const h=a.timestamp?L(a.timestamp):"";n&&(n.textContent=h?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${h}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),l&&(l.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${o(a.message||`${g||"\u793A\u8B66"} ${a.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${o(`[ERROR LOG] ${a.timestamp||""}
URL: ${a.url||""}
Detail: ${a.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],d=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],f=u.filter(h=>h.isExpired).length;if(!i.introEmergencyExpanded){const h=u.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",h),h?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):oe(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),l&&(l.hidden=!0),!d.length){n&&(n.textContent=f>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${f} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const $=d.length,w=((Number(i.introEmergencyTickerIdx)||0)%$+$)%$;i.introEmergencyTickerIdx=w;const T=d[w],M=T.summary||T.title||"";n&&(n.textContent=$>1?`\u751F\u6548\u4E2D ${$} \u5247 \xB7 ${w+1}/${$} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${$>1?"is-flipping":""}" data-ticker-index="${w}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${o(T.category)}</span>
            <p class="intro-emergency-ticker-summary">${o(M)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),oe(e);const y=i.introEmergencyShowExpired?u:d,m=[];for(const h of y){const $=String(h?.category||"").trim();$&&!m.includes($)&&m.push($)}i.introEmergencyCategory!=="all"&&!m.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const S=typeof xe=="function"?xe():d,v=i.introEmergencyUpdatedAt?L(i.introEmergencyUpdatedAt):"";if(n){const h=g?`${g} `:"",$=d.length?`${h}\u751F\u6548\u4E2D ${d.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=v?`${$} \xB7 \u66F4\u65B0 ${v}`:$}if(l){const h=u.length>0;if(l.hidden=!h,h){if(p){const $=[{value:"all",label:`\u5168\u90E8\uFF08${y.length}\uFF09`},...m.map(x=>({value:x,label:`${x}\uFF08${y.filter(w=>w.category===x).length}\uFF09`}))];p.innerHTML=$.map(x=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${o(x.value)}" aria-pressed="${i.introEmergencyCategory===x.value?"true":"false"}">${o(x.label)}</button>`).join("")}c&&(c.hidden=f===0,c.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),c.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${f}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!S.length){const h=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let $="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";h&&y.length>0?$="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&f>0&&($=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${f} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${o($)}</div>`;return}t.innerHTML=S.map(h=>{const $=h.updatedAt?`\u66F4\u65B0 ${L(h.updatedAt)}`:"",x=[h.author||h.source,$].filter(Boolean),w=h.effectiveStr||h.effective||"",T=h.expiresStr||h.expires||"",M=w&&T?`${w} \uFF5E ${T}`:w?`${w} \u8D77`:T?`\u81F3 ${T}`:"",k=h.cap_url||h.url||"",A=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(k)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",H=k&&O(k)?`<a class="intro-emergency-link" href="${o(k)}" target="_blank" rel="noopener noreferrer">${A}</a>`:"";return`
          <div class="intro-emergency-item ${h.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${o(h.category)}</span>
              ${h.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${o(x.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${o(h.title)}</h3>
            ${M?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${o(M)}</p>`:""}
            ${h.summary?`<p class="intro-emergency-summary">${o(h.summary)}</p>`:""}
            ${H}
          </div>
        `}).join("")}function Ue(){const e=b.introWeatherBlock||document.getElementById("intro-weather-block"),t=b.introWeatherGrid,n=b.introWeatherMeta,s=b.introWeatherNote;if(!t)return;const l=(typeof Y=="function"?Y():i.siteConfig)?.frontend?.weather||{},p=Array.isArray(l.locations)&&l.locations.length>0;if(l.enabled===!1||!p){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const c=String(l.region_label||(typeof Y=="function"?Y():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",r=String(l.source_label||"Open-Meteo").trim()||"Open-Meteo",g=String(l.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${c}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),a=i.introWeather;if(!a||!Array.isArray(a.days)||!a.days.length){if(n&&(n.textContent=`${r} \xB7 ${c}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(u,d)=>`
          <div class="intro-weather-day is-skeleton ${d===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${o(g)}</div>`;return}n&&(n.textContent=`${a.regionLabel||c} \xB7 ${a.source||r}`),s&&(a.summaryNote?(s.hidden=!1,s.textContent=a.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=a.days.slice(0,7).map(u=>{const d=Number.isFinite(Number(u.tempLow))&&Number.isFinite(Number(u.tempHigh))?`${u.tempLow}\xB0\u2013${u.tempHigh}\xB0`:"\u2014",f=Number.isFinite(Number(u.popMax))?`\u964D\u96E8 ${u.popMax}%`:"";return`
          <div class="intro-weather-day ${u.isToday?"is-today":""}">
            <span class="intro-weather-wd">${o(u.weekday||"")}</span>
            <span class="intro-weather-date">${o(u.dateLabel||u.date||"")}</span>
            ${It(u.icon)}
            <span class="intro-weather-cond">${o(u.condition||"")}</span>
            <span class="intro-weather-temp">${o(d)}</span>
            ${f?`<span class="intro-weather-pop">${o(f)}</span>`:""}
          </div>
        `}).join("")}function We(){const e=b.introSummaryBody,t=b.introSummaryMeta,n=b.introSummaryToggle,s=b.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const l=i.introSummary;if(!l){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const u=l.updated_at?` \xB7 ${L(l.updated_at)}`:"";t.textContent=`${l.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${u}`}const p=Array.isArray(l.highlights)?l.highlights:[],c=Array.isArray(l.full_sections)?l.full_sections:[],r=c.length>0;s&&(s.hidden=!r),n&&(n.hidden=!r,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const g=p.length?`<ul class="intro-summary-highlights">${p.slice(0,3).map(u=>`
          <li class="intro-summary-highlight-item">
            ${z(u.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${o(u.text||u.summary||"")}</span>
          </li>`).join("")}</ul>`:"",a=r?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${c.map(u=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${z(u.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${o(u.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${o(u.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${o(l.lead_summary||"")}</p>
      ${g}
      ${a}
    `}function Ye(){const e=b.introFocusList,t=b.introFocusMeta;if(!e)return;if(!i.introFocusLocked){if(t&&(t.textContent="\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),e.dataset.focusRenderKey==="skeleton")return;e.dataset.focusRenderKey="skeleton",e.innerHTML=Array.from({length:4},()=>`
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");return}const n=typeof Ce=="function"?Ce(4):[],s=n.length?`items:${n.map(c=>`${c.fp}|${c.title}|${c.category}|${c.outletCount}`).join("||")}`:"empty";if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u7CBE\u9078"),e.dataset.focusRenderKey===s)return;if(e.dataset.focusRenderKey=s,!n.length){R&&(R.disconnect(),R=null),e.innerHTML='<div class="intro-focus-empty">\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const l=window.TonerApp?.renderGradientCoverCardHtml,p=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(c=>{const r=c.sourceItem||c,g=c.publishedAt?L(c.publishedAt):"",a=[];g&&a.push(`<time class="story-time">${o(g)}</time>`),c.outletCount>0&&a.push(`<span class="story-gradient-tag">${c.outletCount} \u5247</span>`);const u=a.join(""),d=typeof l=="function"?l(r,c.fp,c.category||"\u7126\u9EDE",u):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${o(c.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${o(c.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${u}</div>
                </div>
                <div class="story-gradient-cover-title">${o(c.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${o(c.fp)}">
            ${d}
          </button>
        `}).join(""),ge(e),R&&(R.disconnect(),R=null),typeof p=="function"){const c=new Map;n.forEach(a=>{const u=String(a.fp||"").trim();u&&c.set(u,a)});const r=a=>{const u=a?.getAttribute("data-intro-focus-fp")||"",d=c.get(u);if(!d||a.dataset.coverRequested==="1")return;a.dataset.coverRequested="1";const f=d.sourceItem||d;p(f,u).then(y=>{if(!y||Array.isArray(y)&&!y.length)return;const m=a.querySelector(".story-gradient-cover");m&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(m,y,"",{isHero:!1})})},g=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&g.length){R=new IntersectionObserver((a,u)=>{for(const d of a)d.isIntersecting&&(u.unobserve(d.target),r(d.target))},{rootMargin:"280px 0px",threshold:0});for(const a of g)R.observe(a)}else g.forEach(r)}}function Ht(){qe(),Ue(),We(),Ye(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:rt,syncNavUI:ot,updateTabIndicator:Ie,renderDashboard:Fe,renderStories:q,renderIntroDashboard:Ht,renderIntroEmergencyBlock:qe,renderIntroWeatherBlock:Ue,renderIntroSummaryBlock:We,renderIntroFocusBlock:Ye})})();
