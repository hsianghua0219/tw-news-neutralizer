(()=>{const{VIEW_LABELS:Ot,WEEKDAY_LABELS:qt,state:i,els:y,isCategoryEnabled:Ut,saveStoredPrefs:Wt,escapeHtml:l,formatParagraphsHtml:H,isSafeHttpUrl:F,getCategory:ut,getSoftToneClass:O,getTags:Y,getContentType:q,buildShortLead:G,formatTime:C,formatFullEditionDate:Z,getTaipeiTodayYYMMDD:st,getResetAnchorInfo:zt,normalizeSources:V,normalizeStructuredPerspectives:mt,parseTopicPerspectives:Yt,getDigestLink:ft,getRelatedNewsLinks:Gt,findGeneratedEdition:Zt,getFilteredArticles:gt,getLongTermTopics:ht,getTimelineNodes:yt,getFilteredEmergencyAlerts:bt,getIntroFocusItems:vt,normalizeSafeArticleFile:$t,getSiteConfig:U,getSiteBrand:K,getSiteTimezone:J,getCoreRssPublishers:wt,resolvePublisherInfo:X,resolvePublisherDisplayName:St}=window.TonerApp,kt=1024,Vt=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],Kt=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let L=null,B=null,N=null,P=null;const it=new Set,ot=new Set;function Jt(){B&&(B.disconnect(),B=null),N&&(N.disconnect(),N=null)}function rt(){const t=document.getElementById("story-scroll-sentinel");!t||typeof IntersectionObserver!="function"||(B=new IntersectionObserver(e=>{e.some(s=>s.isIntersecting)&&(B&&(B.disconnect(),B=null),Xt())},{rootMargin:"420px 0px",threshold:0}),B.observe(t))}function Xt(){if(i.view==="live"){const t=gt(),e=Math.max(18,Number(i.visibleStoryCount)||18);if(t.length>e){i.visibleStoryCount=e+18,j();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(s=>{s>0&&(i.visibleStoryCount=Math.max(e+18,Number(i.visibleStoryCount)||18),j())});return}if(i.view==="topics"){const t=ht(),e=Math.max(16,Number(i.visibleTopicCount)||16);t.length>e&&(i.visibleTopicCount=e+16,j());return}if(i.view==="timeline"){const t=Math.max(36,Number(i.visibleTimelineCount)||36),e=yt(),s=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((s>0?e.filter(a=>a.weight>=s).length:e.length)>t){i.visibleTimelineCount=t+36,j();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(a=>{a>0&&(i.visibleTimelineCount=Math.max(t+36,Number(i.visibleTimelineCount)||36),j())})}}function At(t,e){if(!t||!e||it.has(e)||typeof window.TonerApp?.preloadCoverForItem!="function")return;it.add(e);const s=()=>{window.TonerApp.preloadCoverForItem(t,e,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1500}):setTimeout(s,180)}function xt(t,e){if(!t||!e||ot.has(e))return;const s=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof s!="function")return;ot.add(e);const n=()=>{s(t,e)};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1800}):setTimeout(n,220)}function R(t,e=""){const s=String(t||"").trim();return s?`<span class="${["soft-pill",typeof O=="function"?O(s):"tone-0",e].filter(Boolean).join(" ")}">${l(s)}</span>`:""}function at(t){return t.length?`<div class="tag-row">${t.map(e=>R(`#${e}`,"tag-chip")).join("")}</div>`:""}function Ct(t){const e=!!(t&&typeof t=="object"&&t.immediate);if(!y.navInner)return;L||(L=y.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),L.className="pub-tab-indicator",L.setAttribute("aria-hidden","true"),L.parentElement||y.navInner.appendChild(L));const s=y.viewButtons.find(c=>c.getAttribute("data-view")===i.view);if(!s)return;const n=Math.max(0,Math.round(s.offsetLeft+10)),a=Math.max(16,Math.round(s.offsetWidth-20));if(e){L.classList.add("is-repositioning"),L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${n}px`),L.offsetWidth,L.classList.remove("is-repositioning");return}L.style.setProperty("--indicator-w",`${a}px`),L.style.setProperty("--indicator-x",`${n}px`)}function Qt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const t=document.getElementById("theme-color-meta");t&&t.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const e of y.prefButtons){const s=e.getAttribute("data-pref"),n=e.getAttribute("data-value"),a=s==="theme"&&i.theme===n||s==="font"&&i.font===n||s==="text-size"&&i.textSize===n;e.setAttribute("aria-pressed",a?"true":"false")}Wt({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&j()}function lt(){const t=i.defaultCategoryList||[];return t.length?t.every(e=>i.activeCategories.has(e)):!0}function te(){const t=i.view==="about",e=lt();for(const s of y.viewButtons)s.setAttribute("aria-current",s.getAttribute("data-view")===i.view?"true":"false");y.catAllButton&&(y.catAllButton.setAttribute("aria-pressed",e?"true":"false"),y.catAllButton.classList.toggle("is-active",e));for(const s of y.catButtons){const n=String(s.getAttribute("data-cat")||"").trim(),a=!e&&Ut(n);s.setAttribute("aria-pressed",a?"true":"false"),s.classList.toggle("is-active",a)}y.categoryBar&&(y.categoryBar.hidden=t),y.controlsWrap&&(y.controlsWrap.hidden=t),y.zoomBar&&(y.zoomBar.hidden=i.view!=="timeline");for(const s of y.zoomButtons)s.setAttribute("aria-pressed",s.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ct)}function ee(t,e){if(!F(t))return"";const n=`\u8A2A\u554F${(typeof St=="function"?St(e,{fallbackUrl:t,fallback:"\u539F\u7AD9"}):String(e||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${l(t)}" target="_blank" rel="noopener noreferrer">${l(n)}</a>`}function ct(t){const e=F(t.url)?t.url:"",s=typeof X=="function"?X({publisher_id:t.publisherId||t.publisher_id,canonical_publisher:t.canonical_publisher,source:t.source,publisher:t.publisher,title:t.title,url:t.url},t.url||"",t.title||""):null,n=String(s?.displayName||t.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",a=String(t.title||e||"\u67E5\u770B\u5831\u5C0E").trim(),c=s?.id||t.publisherId||n,o=`
      <span class="related-report-pub soft-pill ${typeof O=="function"?O(c):"tone-0"}" title="${l(n)}">${l(n)}</span>
      <span class="related-report-title">${l(a)}</span>
    `;return e?`
        <a class="related-report-item" href="${l(e)}" target="_blank" rel="noopener noreferrer" title="${l(`${n}\uFF1A${a}`)}">
          ${o}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${l(`${n}\uFF1A${a}`)}">
        ${o}
      </div>
    `}function ne(t){return!t||!t.fp?"":`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(t.fp)}" data-open-edition-fp="${l(t.fp)}" title="${l(t.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${l(t.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function se(t){if(!t||typeof t!="object")return"";const e=String(t.fp||"").trim();if(!e)return"";const s=(i.articles||[]).find(g=>String(g?.fp||"").trim()===e)||null,n=String(t.title||s?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),a=String(t.article_file||s?.article_file||"").trim(),c=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(a)&&!a.includes("..")?a:"",r=t.published_at?C(t.published_at):"",o=r?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${r}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${l(e)}" data-open-edition-fp="${l(e)}"${c?` data-open-edition-file="${l(c)}"`:""} title="${l(n)}">
          <span class="topic-edition-badge">${l(o)}</span>
          <span class="topic-edition-title">${l(n)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Tt(t,e){if(!Array.isArray(t)||!t.length)return"";const s=String(e||""),n=t.filter(c=>{if(!c||typeof c!="object")return!1;const r=String(c.note||c.update_note||"").trim();return r?!s.includes(r):!1});return n.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${n.map(c=>{const r=String(c.note||c.update_note||"").trim(),o=c.updated_at?C(c.updated_at):"",g=o?`\u5F8C\u7E8C\u9032\u5C55\u30FB${o}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${l(g)}</span></div>
            <div class="topic-perspective-content">${H(r,"topic-para")||`<p class="topic-para">${l(r)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}const Mt=100,ie=5,oe=new Set(["youtube","ptt","plurk","bahamut"]),re=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.ptt.cc","ptt.cc","www.plurk.com","plurk.com","forum.gamer.com.tw"]),ae={youtube:{fallbackLabel:"YouTube",pillClass:"tone-2"},ptt:{fallbackLabel:"PTT",pillClass:"tone-1"},plurk:{fallbackLabel:"Plurk \u5657\u6D6A",pillClass:"tone-3"},bahamut:{fallbackLabel:"\u5DF4\u54C8\u59C6\u7279",pillClass:"tone-4"}};function le(t,e=""){if(!F(t))return!1;try{const s=new URL(String(t).trim());if(s.protocol!=="https:")return!1;const n=s.hostname.toLowerCase();return!(!re.has(n)||e==="ptt"&&!s.pathname.startsWith("/bbs/")||e==="plurk"&&!s.pathname.startsWith("/p/")||e==="bahamut"&&(n!=="forum.gamer.com.tw"||!s.pathname.startsWith("/C.php")))}catch{return!1}}function ce(t){if(!Array.isArray(t)||!t.length)return"";const e=[];for(const n of t){if(!n||typeof n!="object")continue;const a=String(n.platform||"").trim().toLowerCase();if(!oe.has(a))continue;const c=String(n.url||"").trim();if(!le(c,a))continue;let r=String(n.excerpt||"").replace(/\s+/g," ").trim();if(!r)continue;let o=!!n.truncated;r.length>Mt&&(r=r.slice(0,Mt).trimEnd(),o=!0);const g=ae[a]||{fallbackLabel:"\u793E\u7FA4",pillClass:"tone-1"},p=String(n.source_label||g.fallbackLabel).trim().slice(0,28),u=String(n.author||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/\s+/g," ").trim().replace(/[:：]+$/,"").trim().slice(0,36),d=String(n.title||"").replace(/\s+/g," ").trim().slice(0,80);if(e.push({platform:a,pillClass:g.pillClass,sourceLabel:p,author:u,excerpt:r,truncated:o,url:c,title:d}),e.length>=ie)break}if(!e.length)return"";const s=e.map(n=>{const a=n.truncated?`<a class="community-comment-ellipsis" href="${l(n.url)}" target="_blank" rel="noopener noreferrer" title="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u9EDE\u64CA\u524D\u5F80\u539F\u7AD9\u67E5\u770B\u5B8C\u6574\u7559\u8A00" aria-label="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u524D\u5F80\u539F\u7AD9\u67E5\u770B">\u2026</a>`:"",c=n.author?`<strong class="community-comment-author">${l(n.author)}\uFF1A</strong>`:"",r=n.title?`${n.sourceLabel}\uFF5C${n.title}`:n.sourceLabel;return`
          <li class="community-comment-item">
            <div class="community-comment-meta">
              <span class="soft-pill ${n.pillClass} community-comment-source" title="${l(r)}">${l(n.sourceLabel)}</span>
              <a class="community-comment-origin" href="${l(n.url)}" target="_blank" rel="noopener noreferrer" title="${l(r)}">${n.truncated?"\u539F\u7AD9\u5168\u6587 \u2197":"\u524D\u5F80\u539F\u4E32 \u2197"}</a>
            </div>
            <p class="community-comment-text">${c}${l(n.excerpt)}${a}</p>
          </li>
        `}).join("");return`
      <section class="community-comments-panel" aria-label="\u7DB2\u53CB\u71B1\u8A55\uFF08\u539F\u6587\u7247\u6BB5\uFF09">
        <div class="community-comments-head">
          <h4 class="detail-subheading community-comments-heading">\u7DB2\u53CB\u71B1\u8A55\uFF08${e.length}\uFF09</h4>
        </div>
        <ul class="community-comments-list">${s}</ul>
      </section>
    `}function W(t){const e=Number(t);return!Number.isFinite(e)||e<0?"\u2014":e>=1024?`${(e/1024).toFixed(2)} GB`:`${e.toFixed(1)} MB`}function de(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Et(){const t=document.getElementById("metric-articles"),e=document.getElementById("metric-modes"),s=document.getElementById("metric-tokens"),n=document.getElementById("metric-updated"),a=document.getElementById("metric-monthly-tokens"),c=document.getElementById("metric-monthly-note"),r=de();if(!t&&!r)return;const o=i.systemStatus,g=zt(Date.now(),o?.daily_reset_hour??o?.quota_reset_hour??0);if(t)if(!o)t.textContent="\u2014",e&&(e.textContent="\u2014"),s&&(s.textContent="0 tokens"),n&&(n.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${g.resetLabel}`),a&&(a.textContent="0 tokens"),c&&(c.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${g.resetLabel}`);else{const p=o.latest_edition||{},u=Number.isFinite(Number(o.edition_total_count))?Number(o.edition_total_count):(i.articles||[]).filter(k=>k&&q(k)==="edition").length,d=Date.now()-864e5;let f=0,b=0;for(const k of i.articles||[]){if(!k)continue;const M=new Date(k.published_at||"").getTime();(!Number.isFinite(M)||M>=d)&&(q(k)==="edition"?f+=1:b+=1)}const h=Array.isArray(o.recent_editions)?o.recent_editions:[],w=k=>String(k?.cycle_date||k?.date||"").trim(),$=w(o.latest_edition),m=h.filter(k=>k&&w(k)===g.cycleYYMMDD),v=m.reduce((k,M)=>k+Number(M.total_tokens||0),0),S=o.daily_usage&&typeof o.daily_usage=="object"?o.daily_usage[g.cycleYYMMDD]:void 0,A=S!==void 0&&Number.isFinite(Number(S))?Math.max(Number(S),v):m.length?v:$&&$!==g.cycleYYMMDD?0:Number(o.total_usage?.total_tokens||0),x=h.filter(k=>k&&w(k).startsWith(`${g.cycleYM}/`)),T=x.reduce((k,M)=>k+Number(M.total_tokens||0),0),E=o.monthly_usage&&typeof o.monthly_usage=="object"?o.monthly_usage[g.cycleYM]:void 0,I=E!==void 0&&Number.isFinite(Number(E))?Math.max(Number(E),T):x.length?T:$&&!$.startsWith(`${g.cycleYM}/`)?0:Number(o.total_usage?.total_tokens||0);if(t.textContent=`${u} \u7BC7`,e&&(e.textContent=`${f} / ${b}`),s&&(s.textContent=`${Number(A||0).toLocaleString()} tokens`),n){const k=o.updated_at||p.generated_at;n.textContent=k?`\u672C\u65E5\u7528\u91CF\uFF08${g.resetLabel}\uFF09\xB7 ${C(k)}`:`\u672C\u65E5\u7528\u91CF\uFF08${g.resetLabel}\uFF09`}a&&(a.textContent=`${Number(I||0).toLocaleString()} tokens`),c&&(c.textContent=`\u672C\u6708\u7528\u91CF\uFF08${g.cycleYM} \xB7 ${g.resetLabel}\uFF09`)}if(r){const p=o?.storage||{},d=String(p.mode||"").trim().toLowerCase()==="local_json",f=i.githubMeta,b=Number(p.quota_mb??p.total_mb??o?.repo_quota_mb??kt),h=Number.isFinite(b)&&b>0?b:kt,w=f&&typeof f.usedMb=="number"&&Number.isFinite(f.usedMb)?f.usedMb:Number(p.used_mb??o?.repo_used_mb??NaN);if(Number.isFinite(w)&&w>=0){const T=Math.min(h,w),E=Math.max(0,h-T),I=Math.min(100,Math.max(0,T/h*100));r.sourceEl.textContent=f?.fullName?`GitHub \xB7 ${f.fullName}`:d?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",r.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${W(T)}\uFF08${I.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${W(E)}\uFF08\u57FA\u6E96 ${W(h)}\uFF09`,r.fillEl.style.width=`${I.toFixed(1)}%`,r.trackEl.setAttribute("aria-valuenow",I.toFixed(1))}else r.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:d?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",r.figuresEl.textContent=d?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${W(h)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${W(h)}\uFF09`,r.fillEl.style.width="0%",r.trackEl.setAttribute("aria-valuenow","0");const $=o?.updated_at||o?.latest_edition?.generated_at||f?.pushedAt||f?.updatedAt,m=$?C($):"\u2014",v=o?.last_github_sync_at||f?.pushedAt||"",S=v?C(v):"\u5F85\u6BCF\u65E5\u540C\u6B65",A=String(p.retention_policy||o?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),x=String(o?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d||!i.githubRepo&&!f&&!o?.last_github_sync_at?r.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${m} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${A}`:r.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${m} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${A} \xB7 \u914D\u984D\uFF1A${x}`}}function Me(t,e){const s=l(t?.label||e),n=Array.isArray(t?.points)?t.points.map(c=>String(c||"").trim()).filter(Boolean):[],a=n.length?`<ul>${n.map(c=>`<li>${H(c,"side-point-para")||l(c)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${s}</span>${a}</div>`}function pe(){return`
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
    `}function ue(t,e=""){const s=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null;let n=V(t);const a=ft(t);if(s&&!s.isPrimarySource&&a&&F(a.url)){const v=a.url.replace(/\/+$/,"").toLowerCase();n.some(A=>String(A.url||"").replace(/\/+$/,"").toLowerCase()===v)||(n=[{publisherId:a.publisherId||"",source:a.publisher||"\u4E3B\u8981\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:a.url},...n])}const c=mt(t.perspectives),r=Lt(c,"\u89C0\u9EDE\u6574\u7406"),o=n.length?`<div class="related-report-list">${n.map(v=>ct(v)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',g=Y(t),p=at(g),u=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,d=`
      <div class="story-tag-actions-row">
        ${p}
        <div class="story-inline-actions">
          ${u}
          ${e}
        </div>
      </div>
    `,f=se(t.previous_edition),b=H(t.background,"story-paragraph"),h=Tt(t.updates,t.background),w=H(t.notice,"notice-paragraph"),$=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(t):"",m=ce(t.community_comments);return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${d}
        ${f}
        ${b?`<div class="story-background">${b}</div>`:""}
        ${h}
        ${r}
        ${w?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${w}</aside>`:""}
        ${m}
        ${$}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${n.length}\uFF09</span>
          ${o}
        </section>
      </div>
    `}function me(){if(!y.storyList)return;const t=typeof K=="function"?K():i.siteConfig?.brand||{},e=Array.isArray(t.pipeline_steps)&&t.pipeline_steps.length?t.pipeline_steps:Vt,s=Array.isArray(t.credits)&&t.credits.length?t.credits:Kt,n=e.map((o,g)=>`<span class="pipeline-step">${l(o)}</span>${g<e.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),a=s.map(o=>o.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${l(o.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${l(o.name)}</strong>
              <span class="about-item-sub">${l(o.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${l(o.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${l(o.name)}</strong>
            <span class="about-item-sub">${l(o.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),c=typeof wt=="function"?wt():[],r=c.length?c.map(o=>`
      <a class="about-item-card about-item-card--rss" href="${l(o.url)}" target="_blank" rel="noopener noreferrer" title="${l(`${o.name} \u2014 ${o.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?R(o.tag,"badge"):""}
            <strong class="about-item-title">${l(o.name)}</strong>
          </div>
          <span class="about-item-url">${l(o.url)}</span>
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
          <div class="pipeline-flow" role="list" aria-label="\u6280\u8853\u6D41\u7A0B">${n}</div>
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
          <div class="about-cards-list">${r}</div>
        </section>
      </div>
    `,Et()}function fe(t,e){const s=new Date(t||"");if(Number.isNaN(s.getTime())){const u=i.editionDateYYMMDD||st();return{key:u,label:u,level:"day"}}const n=typeof J=="function"?J():"Asia/Taipei",a=new Intl.DateTimeFormat("en-CA",{timeZone:n,year:"numeric",month:"2-digit",day:"2-digit"}),c=Object.fromEntries(a.formatToParts(s).map(u=>[u.type,u.value])),r=Number(c.year),o=Number(c.month),g=Number(c.day),p=qt[new Date(Date.UTC(r,o-1,g)).getUTCDay()]||"";if(e==="year")return{key:`${r}`,label:`${r} \u5E74`,level:"year"};if(e==="month")return{key:`${r}-${o}`,label:`${r} \u5E74 ${String(o).padStart(2,"0")} \u6708`,level:"month"};if(e==="week"){const u=Math.ceil((g+new Date(Date.UTC(r,o-1,1)).getUTCDay())/7);return{key:`${r}-${o}-W${u}`,label:`${r} \u5E74 ${String(o).padStart(2,"0")} \u6708 \u7B2C ${u} \u9031`,level:"week"}}return{key:`${r}-${o}-${g}`,label:`${r} \u5E74 ${String(o).padStart(2,"0")} \u6708 ${String(g).padStart(2,"0")} \u65E5\uFF08${p}\uFF09`,level:"day"}}function ge(){if(!y.storyList)return;if(!i.feedsLoaded){y.storyList.innerHTML=Q(5);return}const t=yt();if(!t.length){y.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',y.zoomHint&&(y.zoomHint.textContent="");return}const e=t.length,s=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let n=s>0?t.filter(h=>h.weight>=s):t,a=!1;if(!n.length){const h=Math.max(...t.map($=>$.weight)),w=new Set([...t].sort(($,m)=>m.weight-$.weight).slice(0,Math.min(3,e)).filter($=>$.weight>=h*.85).map($=>$.id));n=t.filter($=>w.has($.id)),a=!0}if(y.zoomHint){const h=e-n.length;s===0?y.zoomHint.textContent=`\u986F\u793A ${n.length} \u500B\u7BC0\u9EDE`:a?y.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${n.length} / ${e} \u500B\u7BC0\u9EDE`:y.zoomHint.textContent=h>0?`\u986F\u793A ${n.length} / ${e} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${n.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const c=n.length,r=Math.max(36,Number(i.visibleTimelineCount)||36),o=n.slice(0,r),g=c>o.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,p=t[e-1],u=typeof J=="function"?J():"Asia/Taipei",d=p?.timestamp?Z(new Intl.DateTimeFormat("en-CA",{timeZone:u,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(p.timestamp)).replace(/-/g,"/")):Z(i.editionDateYYMMDD||st());let f="";const b=o.map(h=>{const w=fe(h.timestamp,i.timelineZoom),$=w.key!==f?(f=w.key,`<div class="chronicle-stamp chronicle-stamp--${w.level}" role="heading" aria-level="3">${l(w.label)}</div>`):"",m=[`chronicle-item--tier-${h.tier}`,h.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",h.tier==="lg"?"chronicle-item--prominent":""].filter(Boolean).join(" "),v=[];h.inTopic&&v.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),h.isNewStage?v.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):h.updateCount>0&&v.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),h.outletCount>=3&&v.push(`<span class="chronicle-cue">${h.outletCount}\u6E90</span>`);const S=h.inTopic&&h.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${h.topicTitle}\uFF08\u6B0A\u91CD ${h.weight}\uFF09`:`${h.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${h.weight}\uFF09`;return`
          ${$}
          <div class="chronicle-item ${m}">
            <div class="chronicle-meta-inline">
              <span class="chronicle-time">${l(C(h.timestamp))}</span>
              ${R(h.category,"chronicle-cat-pill")}
              ${v.join("")}
            </div>
            <button type="button" class="chronicle-link" data-open-from-timeline="${l(h.id)}" title="${l(S)}">${l(h.title)}</button>
          </div>
        `}).join("");y.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${b}
        ${g?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${l(d)}</div>
      </div>
    `,rt()}function he(t){const e=V(t);if(e.length)return e;const s=Array.isArray(t.recent_titles)?t.recent_titles.map(c=>String(c||"").trim()).filter(Boolean):[],n=Array.isArray(t.sources)?t.sources.map(c=>String(c||"").trim()).filter(Boolean):[],a=Array.isArray(t.publisher_ids)?t.publisher_ids.map(c=>String(c||"").trim()).filter(Boolean):[];return s.map((c,r)=>{const o=a[r]||n[r]||n[0]||"",g=typeof X=="function"?X(o,"",c):{id:"",displayName:o||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:g.id||a[r]||"",source:g.displayName||o||"\u5A92\u9AD4\u4F86\u6E90",title:c,url:"",publishedAt:""}})}function Lt(t,e="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${l(e)}</h4>
        <div class="topic-perspectives-list">
          ${t.map(s=>{const n=String(s?.actor||"").trim(),a=Array.isArray(s?.points)?s.points.map(g=>String(g||"").trim()).filter(Boolean):[],c=n&&typeof O=="function"?O(n):"tone-0",r=n?`<div class="topic-perspective-actor"><span class="soft-pill ${c}">${l(n)}</span></div>`:"",o=a.length?a.map(g=>`<p class="topic-para">${l(g)}</p>`).join(""):"";return!r&&!o?"":`
                <div class="topic-perspective-row">
                  ${r}
                  ${o?`<div class="topic-perspective-content">${o}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function ye(t){const e=H(t,"topic-para");return e?e.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function be(t){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${t.map(e=>{const s=ye(e);return s?`<div class="topic-reflection-item">${s}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function ve(){if(!y.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){y.storyList.innerHTML=Q(4);return}const t=ht();if(!t.length){const o=!lt();y.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${o?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let e=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const o=t.findIndex((g,p)=>String(g.id||`topic-${p}`)===i.expandedTopicId);o>=e&&(e=o+4,i.visibleTopicCount=e)}const s=t.slice(0,e),n=t.length>s.length,a=s.map((o,g)=>{const p=String(o.id||`topic-${g}`),u=Number(o.report_count??o.hit_count??1),d=i.expandedTopicId===p,f=C(o.updated_at||o.created_at),b=`<time class="story-time">${l(f)}</time><span class="story-gradient-tag">${u} \u5247</span>`,h=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(o,p,"\u8B70\u984C",b):"";return`
          <button
            type="button"
            class="poker-topic-card ${d?"is-selected":""}"
            data-toggle-topic="${l(p)}"
            aria-expanded="${d?"true":"false"}"
          >
            ${h}
          </button>
        `}).join(""),c=t.find((o,g)=>String(o.id||`topic-${g}`)===i.expandedTopicId);let r="";if(c){const o=Y(c),g=c.issue_title||c.title||"\u672A\u547D\u540D\u8B70\u984C",p=c.summary||c.context||c.latest_observation||"",u=Number(c.report_count??c.hit_count??1),d=Zt(c),f=he(c),b=d?.fp&&(i.detailCache.get(d.fp)||(i.articles||[]).find(k=>String(k?.fp||"")===d.fp))||null,h=c.perspectives??c.stances??c.viewpoints??null,w=Yt(h),$=b?.perspectives?mt(b.perspectives):[],m=[],v=new Map;for(const k of[...w,...$]){const M=String(k?.actor||"").trim(),z=Array.isArray(k?.points)?k.points.map(_=>String(_||"").trim()).filter(Boolean):[];if(!(!M&&!z.length))if(M&&v.has(M)){const _=v.get(M);for(const nt of z)_.points.includes(nt)||_.points.push(nt)}else{const _={actor:M,points:[...new Set(z)]};m.push(_),M&&v.set(M,_)}}const S=String(b?.background||"").trim(),A=S?H(S,"story-paragraph"):"",x=b?.updates?Tt(b.updates,S):"",T=Array.isArray(c.reflection)?c.reflection:[],E=f.length?`<div class="related-report-list">${f.map(k=>ct(k)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',I=tt(c.updated_at||c.created_at);r=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${l(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${u} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${I?` datetime="${l(I)}"`:""} itemprop="datePublished">${l(C(c.updated_at||c.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${l(g)}</h1>
          ${at(o)}
          ${p?`<div class="story-background" itemprop="articleBody">${H(p,"story-paragraph")}</div>`:""}
          ${ne(d)}
          <div class="story-expanded-body topic-expanded-body">
            ${A?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${A}</div>${x}</section>`:""}
            ${Lt(m,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${be(T)}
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
      `}return y.storyList.innerHTML=`
      <div class="poker-topic-grid" role="list" aria-label="\u8B70\u984C\u8FF7\u4F60\u724C\u7D44">
        ${a}
      </div>
      ${n?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
      ${r}
    `,s}function $e(t,e=[]){const s=[...Array.isArray(e)?e:[],...Gt(t)];if(!s.length)return"";const n=new Set,a=[];for(const r of s){const o=String(r.url||"").replace(/\/+$/,"").toLowerCase();o&&!n.has(o)&&(n.add(o),a.push(r))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${a.slice(0,4).map(r=>ct({publisherId:r.publisherId||r.publisher_id||"",source:r.source||"\u76F8\u95DC\u5A92\u9AD4",title:r.title,url:r.url})).join("")}</div>`}function Q(t=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:t},(s,n)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${n%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function we(t,e){const s=ut(t),n=t.title||"\u672A\u547D\u540D\u9078\u8B80",a=C(t.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${l(e)}">
        <button type="button" class="digest-row-trigger" data-list-open="${l(e)}">
          ${R(s,"digest-cat-pill")}
          <span class="digest-row-title">${l(n)}</span>
          ${a?`<time class="digest-row-time story-time">${l(a)}</time>`:""}
        </button>
      </div>
    `}function It(t,e,{expanded:s=!1}={}){const n=typeof $t=="function"?$t(t?.article_file||""):"";return`
      <button
        type="button"
        class="${s?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${l(e)}"
        ${n?`data-share-file="${l(n)}"`:""}
        aria-label="\u5206\u4EAB\u300C${l(t?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function tt(t){const e=String(t||"").trim();if(!e)return"";const s=new Date(e);return Number.isNaN(s.getTime())?"":s.toISOString()}function Se(t,e){const s=ut(t),n=V(t).length,a=t.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",c=G(t.background),r=C(t.published_at),o=tt(t.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${l(e)}">
        <button type="button" class="edition-card-trigger" data-list-open="${l(e)}">
          <div class="edition-card-meta">
            ${R(s,"edition-cat-pill")}
            ${n>0?`<span class="story-source-count">${n} \u5247\u4F86\u6E90</span>`:""}
            ${r?`<time class="edition-card-time story-time"${o?` datetime="${l(o)}"`:""}>${l(r)}</time>`:""}
          </div>
          <span class="edition-card-title">${l(a)}</span>
          ${c?`<span class="edition-card-lead">${l(c)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${It(t,e,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${l(e)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function dt(t){if(!t)return;const e=t.closest("[data-external-media-card]");if(t.hidden=!0,e){e.classList.add("is-fallback-card");const s=e.querySelector(".rss-external-fallback-card");s&&(s.hidden=!1);const n=e.querySelector(".rss-external-media-caption");n&&!n.dataset.fallbackApplied&&(n.dataset.fallbackApplied="1",n.textContent=n.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function pt(t){if(t){for(const e of t.querySelectorAll("img[data-external-media-img]"))e.addEventListener("error",()=>dt(e),{once:!0}),e.addEventListener("load",()=>{(e.naturalWidth<=1||e.naturalHeight<=1)&&dt(e)},{once:!0}),e.complete&&e.naturalWidth===0&&dt(e);for(const e of t.querySelectorAll("img[data-cover-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const n=e.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");n&&(n.hidden=!1)},{once:!0});for(const e of t.querySelectorAll("img[data-cover-bg-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const s=e.closest(".story-gradient-cover");s?.classList.remove("has-bg-photo");const n=s?.querySelector(".story-gradient-badge");n&&(n.hidden=!0)},{once:!0})}}function _t(t,e,s,n=""){return`
      <nav class="story-footer story-footer--reading${n?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${l(e)}" ${e?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${l(t)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u9000\u51FA\u95B1\u8B80</span>
          </button>
          ${n}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${l(s)}" ${s?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function Ht(t,e,s="",n=""){const a=q(t),c=window.TonerApp?.renderCoverSlotHtml,r=window.TonerApp?.renderExternalRelatedMediaHtml,o=It(t,e,{expanded:!0});if(a==="digest"){const S=t.background||t.digest||t.summary||"",A=ft(t),x=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null,T=typeof r=="function"?r(t):"",E=H(S,"story-paragraph"),I=at(Y(t)),k=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,M=`
        <div class="story-tag-actions-row">
          ${I}
          <div class="story-inline-actions">
            ${k}
            ${o}
          </div>
        </div>
      `,z=C(t.published_at),_=tt(t.published_at),nt=`<time class="story-time"${_?` datetime="${l(_)}"`:""} itemprop="datePublished">${l(z)}</time>`,Ce=typeof c=="function"?c(t,e,"\u9078\u8B80",nt,{headingTag:"h1",itemprop:"headline"}):"",Ft=[];x&&!x.isPrimarySource&&A&&F(A.url)&&Ft.push({publisherId:A.publisherId||"",source:A.publisher||"\u539F\u59CB\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:A.url});const Rt=$e(t,Ft),jt=!T&&A&&F(A.url),Te=Y(t).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${l(e)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${Ce}
          <div class="story-tag-actions-row${Te?"":" is-tags-empty"}">
            ${I}
            <div class="story-inline-actions">
              ${k}
              ${o}
            </div>
          </div>
          ${E?`<div class="story-background story-digest-body" itemprop="articleBody">${E}</div>`:""}
          ${jt||T||Rt?`
            <div class="story-footer--digest">
              ${jt?ee(A.url,A.publisher):""}
              ${T}
              ${Rt}
            </div>
          `:""}
          ${_t(e,s,n,o)}
        </article>
      `}const g=i.detailLoadingFp===e&&!i.detailCache.has(e),p=i.detailCache.has(e)?i.detailCache.get(e):t,u=!!i.editionDetailExpanded,d=V(p).length,f=G(p.background),b=C(p.published_at),h=tt(p.published_at),w=`<time class="story-time"${h?` datetime="${l(h)}"`:""} itemprop="datePublished">${l(b)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,$=typeof c=="function"?c(p,e,"",w,{headingTag:"h1",itemprop:"headline"}):"";let m="";g?m=`
        ${f?`<p class="story-lead" itemprop="articleBody">${l(f)}</p>`:""}
        ${pe()}
      `:u?m=ue(p,o):f&&(m=`<p class="story-lead" itemprop="articleBody">${l(f)}</p>`);const v=i.highlightedFp===e;return`
      <article class="story-card list-active-card ${u&&!g?"is-expanded":""} ${v?"is-share-target":""} is-hydrating-in" data-fp="${l(e)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${$}
        ${m}
        ${_t(e,s,n,o)}
      </article>
    `}function D(t,e,s,n){let a=document.querySelector(t);!a&&n&&(a=document.createElement("meta"),a.setAttribute(e,s),document.head.appendChild(a)),a&&a.setAttribute("content",String(n||""))}function ke(){const t=typeof K=="function"?K():i.siteConfig?.brand||{},e=String(t?.name||"Public News Excerpt Reader").trim(),s=String(t?.description||"").trim();let n="",a="",c=!1;if(i.view==="live"&&i.activeItemFp){const p=i.activeItemFp,u=i.detailCache.get(p)||(i.articles||[]).find((d,f)=>String(d?.fp||`item-${f}`)===p)||null;u&&u.title&&(n=String(u.title).trim(),a=G(u.background||u.digest||u.summary||"")||s,c=!0)}else if(i.view==="topics"&&i.expandedTopicId){const p=(i.topics||[]).find((u,d)=>String(u?.id||`topic-${d}`)===i.expandedTopicId);p&&(n=String(p.issue_title||p.title||"").trim(),a=G(p.summary||p.context||p.latest_observation||"")||s,c=!!n)}const r=y.introDashboard||document.getElementById("intro-dashboard"),o=y.introWeatherBlock||document.getElementById("intro-weather-block"),g=y.introEmergencyBlock||document.getElementById("intro-emergency-block");o&&o.setAttribute("role","complementary"),g&&g.setAttribute("role","complementary"),c&&n?(document.title=`${n}\uFF5C${e}`,document.documentElement.setAttribute("data-reader-article","true"),r&&r.setAttribute("role","complementary"),D('meta[property="og:type"]',"property","og:type","article"),D('meta[property="og:title"]',"property","og:title",n),a&&(D('meta[property="og:description"]',"property","og:description",a),D('meta[name="description"]',"name","description",a))):(document.title=e,document.documentElement.removeAttribute("data-reader-article"),r&&r.removeAttribute("role"),D('meta[property="og:type"]',"property","og:type","website"),D('meta[property="og:title"]',"property","og:title",e),s&&(D('meta[property="og:description"]',"property","og:description",s),D('meta[name="description"]',"name","description",s)))}function j(){if(!y.storyList)return;if(Jt(),ke(),y.editionHeading&&(y.editionHeading.textContent=Ot[i.view]||"\u65B0\u805E"),y.editionDate&&(y.editionDate.textContent=i.editionDateYYMMDD?Z(i.editionDateYYMMDD):Z(st())),i.view==="about")return me();if(i.view==="timeline")return ge();if(i.view==="topics"){const d=ve()||[];pt(y.storyList),rt();const f=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof f=="function"&&d.length){const b=new Map;d.forEach(($,m)=>{b.set(String($.id||`topic-${m}`),$)});const h=$=>{const m=$?.getAttribute("data-toggle-topic")||"",v=b.get(m);!v||$.dataset.coverRequested==="1"||($.dataset.coverRequested="1",f(v,m).then(S=>{if(!S||Array.isArray(S)&&!S.length||i.view!=="topics")return;const A=$.querySelector(".story-gradient-cover");A&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(A,S,"",{isHero:!1})}))},w=[...y.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){N=new IntersectionObserver(($,m)=>{for(const v of $)v.isIntersecting&&(m.unobserve(v.target),h(v.target))},{rootMargin:"260px 0px",threshold:0});for(const $ of w)N.observe($)}else w.slice(0,8).forEach(h)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){y.storyList.innerHTML=Q(6);return}const t=gt();if(!t.length){const d=!lt();y.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const e=i.activeItemFp;let s=Math.max(18,Number(i.visibleStoryCount)||18);if(e){const d=t.findIndex((f,b)=>String(f.fp||`item-${b}`)===e);d>=s&&(s=d+6,i.visibleStoryCount=s)}const n=t.slice(0,s),a=t.length>n.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,c=document.body.classList.contains("is-focus-reading-mode"),r=[];let o=[];const g=()=>{o.length&&(r.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${o.join("")}</div>`),o=[])},p=new Map;if(c&&e){const d=t.findIndex((f,b)=>String(f.fp||`item-${b}`)===e);if(d>=0){const f=t[d];p.set(e,f);const b=d>0?t[d-1]:null,h=d<t.length-1?t[d+1]:null,w=b?String(b.fp||`item-${d-1}`):"",$=h?String(h.fp||`item-${d+1}`):"";r.push(Ht(f,e,w,$))}else r.push(Q(1))}else n.forEach((d,f)=>{const b=String(d.fp||`item-${f}`);if(p.set(b,d),i.activeItemFp===b){g();const h=f>0?t[f-1]:null,w=f<t.length-1?t[f+1]:null,$=h?String(h.fp||`item-${f-1}`):"",m=w?String(w.fp||`item-${f+1}`):"";r.push(Ht(d,b,$,m));return}q(d)==="edition"?(g(),r.push(Se(d,b))):o.push(we(d,b))}),g(),a&&r.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');y.storyList.innerHTML=r.join(""),pt(y.storyList),rt();const u=[...y.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&u.length){N=new IntersectionObserver((f,b)=>{for(const h of f){if(!h.isIntersecting)continue;b.unobserve(h.target);const w=h.target.getAttribute("data-fp")||"",$=p.get(w);$&&(q($)==="edition"?At($,w):xt($,w))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const f of u){const b=f.getAttribute("data-fp")||"";b&&(f.classList.contains("edition-preview-card")?it.has(b)||N.observe(f):d<16&&!ot.has(b)&&(d+=1,N.observe(f)))}}if(e){const d=t.findIndex((m,v)=>String(m.fp||`item-${v}`)===e),f=d>=0?t[d]:null,b=f&&i.detailCache.has(e)?i.detailCache.get(e):f,h=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;b&&typeof h=="function"&&h(b,e).then(m=>{if(!m||Array.isArray(m)&&!m.length||i.activeItemFp!==e)return;const S=y.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(e)}"]`)?.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,m,"",{isHero:!0})});const w=d>0?t[d-1]:null,$=d>=0&&d<t.length-1?t[d+1]:null;for(const[m,v]of[[$,d+1],[w,d-1]]){if(!m)continue;const S=String(m.fp||`item-${v}`);q(m)==="edition"?At(m,S):xt(m,S)}}}function Ae(t){switch(t){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function et(t){t&&(t.removeAttribute("role"),t.removeAttribute("tabindex"),t.removeAttribute("aria-expanded"),t.removeAttribute("aria-label"))}function Bt(){const t=y.introEmergencyBlock,e=y.introEmergencyList,s=y.introEmergencyMeta,n=y.introEmergencyToggle,a=y.introEmergencyControls,c=y.introEmergencyCats,r=y.introEmergencyExpiredToggle;if(!t||!e)return;const o=(typeof U=="function"?U():i.siteConfig)?.frontend?.alerts||{};if(o.enabled===!1){t.hidden=!0;return}t.hidden=!1;const g=String(o.source_name||"").trim();if(!i.introEmergencyLoaded){t.classList.add("is-collapsed"),t.classList.remove("is-clickable"),et(t),s&&(s.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),n&&(n.hidden=!0),a&&(a.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const p=i.introEmergencyError;if(p){t.classList.remove("is-collapsed","is-clickable"),et(t);const m=p.timestamp?C(p.timestamp):"";s&&(s.textContent=m?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${m}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),n&&(n.hidden=!0),a&&(a.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${l(p.message||`${g||"\u793A\u8B66"} ${p.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${l(`[ERROR LOG] ${p.timestamp||""}
URL: ${p.url||""}
Detail: ${p.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const u=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],d=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],f=u.filter(m=>m.isExpired).length;if(!i.introEmergencyExpanded){const m=u.length>0;if(t.classList.add("is-collapsed"),t.classList.toggle("is-clickable",m),m?(t.setAttribute("role","button"),t.setAttribute("tabindex","0"),t.setAttribute("aria-expanded","false"),t.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):et(t),n&&(n.hidden=!0,n.setAttribute("aria-expanded","false")),a&&(a.hidden=!0),!d.length){s&&(s.textContent=f>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${f} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),e.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const v=d.length,A=((Number(i.introEmergencyTickerIdx)||0)%v+v)%v;i.introEmergencyTickerIdx=A;const x=d[A],T=x.summary||x.title||"";s&&(s.textContent=v>1?`\u751F\u6548\u4E2D ${v} \u5247 \xB7 ${A+1}/${v} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),e.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${v>1?"is-flipping":""}" data-ticker-index="${A}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${l(x.category)}</span>
            <p class="intro-emergency-ticker-summary">${l(T)}</p>
          </div>
        </div>
      `;return}t.classList.remove("is-collapsed","is-clickable"),et(t);const b=i.introEmergencyShowExpired?u:d,h=[];for(const m of b){const v=String(m?.category||"").trim();v&&!h.includes(v)&&h.push(v)}i.introEmergencyCategory!=="all"&&!h.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const w=typeof bt=="function"?bt():d,$=i.introEmergencyUpdatedAt?C(i.introEmergencyUpdatedAt):"";if(s){const m=g?`${g} `:"",v=d.length?`${m}\u751F\u6548\u4E2D ${d.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";s.textContent=$?`${v} \xB7 \u66F4\u65B0 ${$}`:v}if(a){const m=u.length>0;if(a.hidden=!m,m){if(c){const v=[{value:"all",label:`\u5168\u90E8\uFF08${b.length}\uFF09`},...h.map(S=>({value:S,label:`${S}\uFF08${b.filter(A=>A.category===S).length}\uFF09`}))];c.innerHTML=v.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${l(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${l(S.label)}</button>`).join("")}r&&(r.hidden=f===0,r.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),r.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${f}\uFF09`)}}if(n&&(n.hidden=!1,n.setAttribute("aria-expanded","true"),n.textContent="\u6536\u5408\u5FEB\u5831"),!w.length){const m=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let v="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";m&&b.length>0?v="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&f>0&&(v=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${f} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),e.innerHTML=`<div class="intro-emergency-empty">${l(v)}</div>`;return}e.innerHTML=w.map(m=>{const v=m.updatedAt?`\u66F4\u65B0 ${C(m.updatedAt)}`:"",S=[m.author||m.source,v].filter(Boolean),A=m.effectiveStr||m.effective||"",x=m.expiresStr||m.expires||"",T=A&&x?`${A} \uFF5E ${x}`:A?`${A} \u8D77`:x?`\u81F3 ${x}`:"",E=m.cap_url||m.url||"",k=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(E)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",M=E&&F(E)?`<a class="intro-emergency-link" href="${l(E)}" target="_blank" rel="noopener noreferrer">${k}</a>`:"";return`
          <div class="intro-emergency-item ${m.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${l(m.category)}</span>
              ${m.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${l(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${l(m.title)}</h3>
            ${T?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${l(T)}</p>`:""}
            ${m.summary?`<p class="intro-emergency-summary">${l(m.summary)}</p>`:""}
            ${M}
          </div>
        `}).join("")}function Nt(){const t=y.introWeatherBlock||document.getElementById("intro-weather-block"),e=y.introWeatherGrid,s=y.introWeatherMeta,n=y.introWeatherNote;if(!e)return;const a=(typeof U=="function"?U():i.siteConfig)?.frontend?.weather||{},c=Array.isArray(a.locations)&&a.locations.length>0;if(a.enabled===!1||!c){t&&(t.hidden=!0);return}t&&(t.hidden=!1);const r=String(a.region_label||(typeof U=="function"?U():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",o=String(a.source_label||"Open-Meteo").trim()||"Open-Meteo",g=String(a.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${r}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),p=i.introWeather;if(!p||!Array.isArray(p.days)||!p.days.length){if(s&&(s.textContent=`${o} \xB7 ${r}`),n&&(n.hidden=!0,n.textContent=""),!i.introWeatherLoaded){e.innerHTML=Array.from({length:7},(u,d)=>`
          <div class="intro-weather-day is-skeleton ${d===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}e.innerHTML=`<div class="intro-weather-empty">${l(g)}</div>`;return}s&&(s.textContent=`${p.regionLabel||r} \xB7 ${p.source||o}`),n&&(p.summaryNote?(n.hidden=!1,n.textContent=p.summaryNote):(n.hidden=!0,n.textContent="")),e.innerHTML=p.days.slice(0,7).map(u=>{const d=Number.isFinite(Number(u.tempLow))&&Number.isFinite(Number(u.tempHigh))?`${u.tempLow}\xB0\u2013${u.tempHigh}\xB0`:"\u2014",f=Number.isFinite(Number(u.popMax))?`\u964D\u96E8 ${u.popMax}%`:"";return`
          <div class="intro-weather-day ${u.isToday?"is-today":""}">
            <span class="intro-weather-wd">${l(u.weekday||"")}</span>
            <span class="intro-weather-date">${l(u.dateLabel||u.date||"")}</span>
            ${Ae(u.icon)}
            <span class="intro-weather-cond">${l(u.condition||"")}</span>
            <span class="intro-weather-temp">${l(d)}</span>
            ${f?`<span class="intro-weather-pop">${l(f)}</span>`:""}
          </div>
        `}).join("")}function Pt(){const t=y.introSummaryBody,e=y.introSummaryMeta,s=y.introSummaryToggle,n=y.introSummaryFoot||document.getElementById("intro-summary-foot");if(!t)return;const a=i.introSummary;if(!a){if(e&&(e.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),s&&(s.hidden=!0),n&&(n.hidden=!0),!i.introSummaryLoaded){t.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}t.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(e){const u=a.updated_at?` \xB7 ${C(a.updated_at)}`:"";e.textContent=`${a.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${u}`}const c=Array.isArray(a.highlights)?a.highlights:[],r=Array.isArray(a.full_sections)?a.full_sections:[],o=r.length>0;n&&(n.hidden=!o),s&&(s.hidden=!o,s.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),s.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const g=c.length?`<ul class="intro-summary-highlights">${c.slice(0,3).map(u=>`
          <li class="intro-summary-highlight-item">
            ${R(u.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${l(u.text||u.summary||"")}</span>
          </li>`).join("")}</ul>`:"",p=o?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${r.map(u=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${R(u.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${l(u.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${l(u.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";t.innerHTML=`
      <p class="intro-summary-lead">${l(a.lead_summary||"")}</p>
      ${g}
      ${p}
    `}function Dt(){const t=y.introFocusList,e=y.introFocusMeta;if(!t)return;if(!i.introFocusLocked){if(e&&(e.textContent="\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),t.dataset.focusRenderKey==="skeleton")return;t.dataset.focusRenderKey="skeleton",t.innerHTML=Array.from({length:4},()=>`
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");return}const s=typeof vt=="function"?vt(4):[],n=s.length?`items:${s.map(r=>`${r.fp}|${r.title}|${r.category}|${r.outletCount}`).join("||")}`:"empty";if(e&&(e.textContent=s.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${s.length} \u5247`:"\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u7CBE\u9078"),t.dataset.focusRenderKey===n)return;if(t.dataset.focusRenderKey=n,!s.length){P&&(P.disconnect(),P=null),t.innerHTML='<div class="intro-focus-empty">\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const a=window.TonerApp?.renderGradientCoverCardHtml,c=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(t.innerHTML=s.map(r=>{const o=r.sourceItem||r,g=r.publishedAt?C(r.publishedAt):"",p=[];g&&p.push(`<time class="story-time">${l(g)}</time>`),r.outletCount>0&&p.push(`<span class="story-gradient-tag">${r.outletCount} \u5247</span>`);const u=p.join(""),d=typeof a=="function"?a(o,r.fp,r.category||"\u7126\u9EDE",u):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${l(r.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${l(r.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${u}</div>
                </div>
                <div class="story-gradient-cover-title">${l(r.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${l(r.fp)}">
            ${d}
          </button>
        `}).join(""),pt(t),P&&(P.disconnect(),P=null),typeof c=="function"){const r=new Map;s.forEach(p=>{const u=String(p.fp||"").trim();u&&r.set(u,p)});const o=p=>{const u=p?.getAttribute("data-intro-focus-fp")||"",d=r.get(u);if(!d||p.dataset.coverRequested==="1")return;p.dataset.coverRequested="1";const f=d.sourceItem||d;c(f,u).then(b=>{if(!b||Array.isArray(b)&&!b.length)return;const h=p.querySelector(".story-gradient-cover");h&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(h,b,"",{isHero:!1})})},g=[...t.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&g.length){P=new IntersectionObserver((p,u)=>{for(const d of p)d.isIntersecting&&(u.unobserve(d.target),o(d.target))},{rootMargin:"280px 0px",threshold:0});for(const p of g)P.observe(p)}else g.forEach(o)}}function xe(){Bt(),Nt(),Pt(),Dt(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:Qt,syncNavUI:te,updateTabIndicator:Ct,renderDashboard:Et,renderStories:j,renderIntroDashboard:xe,renderIntroEmergencyBlock:Bt,renderIntroWeatherBlock:Nt,renderIntroSummaryBlock:Pt,renderIntroFocusBlock:Dt})})();
