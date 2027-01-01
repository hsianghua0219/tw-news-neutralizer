(()=>{const{VIEW_LABELS:Vt,WEEKDAY_LABELS:Jt,state:i,els:b,isCategoryEnabled:Xt,saveStoredPrefs:Qt,escapeHtml:r,formatParagraphsHtml:D,isSafeHttpUrl:F,getCategory:yt,getSoftToneClass:W,getTags:Q,getContentType:Y,buildShortLead:J,formatTime:L,formatFullEditionDate:tt,getTaipeiTodayYYMMDD:lt,getResetAnchorInfo:te,normalizeSourceUrlKey:vt,articleMatchesFp:$t,normalizeSources:Z,normalizeStructuredPerspectives:wt,parseTopicPerspectives:ee,getDigestLink:St,getRelatedNewsLinks:ne,findGeneratedEdition:se,getFilteredArticles:At,getLongTermTopics:kt,getTimelineNodes:xt,getFilteredEmergencyAlerts:Ct,getIntroFocusItems:Tt,normalizeSafeArticleFile:et,getSiteConfig:K,getSiteBrand:nt,getSiteTimezone:st,getCoreRssPublishers:Mt,resolvePublisherInfo:it,resolvePublisherDisplayName:Et}=window.TonerApp,Lt=1024,ie=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],re=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let B=null,R=null,j=null,O=null;const ct=new Set,dt=new Set;function oe(){R&&(R.disconnect(),R=null),j&&(j.disconnect(),j=null)}function pt(){const t=document.getElementById("story-scroll-sentinel");!t||typeof IntersectionObserver!="function"||(R=new IntersectionObserver(e=>{e.some(n=>n.isIntersecting)&&(R&&(R.disconnect(),R=null),ae())},{rootMargin:"420px 0px",threshold:0}),R.observe(t))}function ae(){if(i.view==="live"){const t=At(),e=Math.max(18,Number(i.visibleStoryCount)||18);if(t.length>e){i.visibleStoryCount=e+18,G();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(e+18,Number(i.visibleStoryCount)||18),G())});return}if(i.view==="topics"){const t=kt(),e=Math.max(16,Number(i.visibleTopicCount)||16);t.length>e&&(i.visibleTopicCount=e+16,G());return}if(i.view==="timeline"){const t=Math.max(36,Number(i.visibleTimelineCount)||36),e=xt(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?e.filter(l=>l.weight>=n).length:e.length)>t){i.visibleTimelineCount=t+36,G();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(l=>{l>0&&(i.visibleTimelineCount=Math.max(t+36,Number(i.visibleTimelineCount)||36),G())})}}function _t(t,e){if(!t||!e||ct.has(e)||typeof window.TonerApp?.preloadCoverForItem!="function")return;ct.add(e);const n=()=>{window.TonerApp.preloadCoverForItem(t,e,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function It(t,e){if(!t||!e||dt.has(e))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;dt.add(e);const s=()=>{n(t,e)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function z(t,e=""){const n=String(t||"").trim();return n?`<span class="${["soft-pill",typeof W=="function"?W(n):"tone-0",e].filter(Boolean).join(" ")}">${r(n)}</span>`:""}function ut(t){return t.length?`<div class="tag-row">${t.map(e=>z(`#${e}`,"tag-chip")).join("")}</div>`:""}function Ht(t){const e=!!(t&&typeof t=="object"&&t.immediate);if(!b.navInner)return;B||(B=b.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),B.className="pub-tab-indicator",B.setAttribute("aria-hidden","true"),B.parentElement||b.navInner.appendChild(B));const n=b.viewButtons.find(u=>u.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),l=Math.max(16,Math.round(n.offsetWidth-20));if(e){B.classList.add("is-repositioning"),B.style.setProperty("--indicator-w",`${l}px`),B.style.setProperty("--indicator-x",`${s}px`),B.offsetWidth,B.classList.remove("is-repositioning");return}B.style.setProperty("--indicator-w",`${l}px`),B.style.setProperty("--indicator-x",`${s}px`)}function le(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const t=document.getElementById("theme-color-meta");t&&t.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const e of b.prefButtons){const n=e.getAttribute("data-pref"),s=e.getAttribute("data-value"),l=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;e.setAttribute("aria-pressed",l?"true":"false")}Qt({theme:i.theme,font:i.font,textSize:i.textSize})}function mt(){const t=i.defaultCategoryList||[];return t.length?t.every(e=>i.activeCategories.has(e)):!0}function ce(){const t=i.view==="about",e=mt();for(const n of b.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");b.catAllButton&&(b.catAllButton.setAttribute("aria-pressed",e?"true":"false"),b.catAllButton.classList.toggle("is-active",e));for(const n of b.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),l=!e&&Xt(s);n.setAttribute("aria-pressed",l?"true":"false"),n.classList.toggle("is-active",l)}b.categoryBar&&(b.categoryBar.hidden=t),b.controlsWrap&&(b.controlsWrap.hidden=t),b.zoomBar&&(b.zoomBar.hidden=i.view!=="timeline");for(const n of b.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Ht)}function de(t,e){if(!F(t))return"";const s=`\u8A2A\u554F${(typeof Et=="function"?Et(e,{fallbackUrl:t,fallback:"\u539F\u7AD9"}):String(e||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${r(t)}" target="_blank" rel="noopener noreferrer">${r(s)}</a>`}function ft(t){const e=F(t.url)?t.url:"",n=typeof it=="function"?it({publisher_id:t.publisherId||t.publisher_id,canonical_publisher:t.canonical_publisher,source:t.source,publisher:t.publisher,title:t.title,url:t.url},t.url||"",t.title||""):null,s=String(n?.displayName||t.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",l=String(t.title||e||"\u67E5\u770B\u5831\u5C0E").trim(),u=n?.id||t.publisherId||s,o=`
      <span class="related-report-pub soft-pill ${typeof W=="function"?W(u):"tone-0"}" title="${r(s)}">${r(s)}</span>
      <span class="related-report-title">${r(l)}</span>
    `;return e?`
        <a class="related-report-item" href="${r(e)}" target="_blank" rel="noopener noreferrer" title="${r(`${s}\uFF1A${l}`)}">
          ${o}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${r(`${s}\uFF1A${l}`)}">
        ${o}
      </div>
    `}function pe(t){if(!t||!t.fp)return"";const e=typeof et=="function"?et(t.articleFile||t.article_file||""):"";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${r(t.fp)}" data-open-edition-fp="${r(t.fp)}"${e?` data-open-edition-file="${r(e)}"`:""} title="${r(t.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${r(t.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ue(t){if(!t||typeof t!="object")return"";const e=String(t.fp||"").trim();if(!e)return"";const n=(i.articles||[]).find(h=>String(h?.fp||"").trim()===e)||null,s=String(t.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),l=String(t.article_file||n?.article_file||"").trim(),u=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(l)&&!l.includes("..")?l:"",c=t.published_at?L(t.published_at):"",o=c?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${c}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${r(e)}" data-open-edition-fp="${r(e)}"${u?` data-open-edition-file="${r(u)}"`:""} title="${r(s)}">
          <span class="topic-edition-badge">${r(o)}</span>
          <span class="topic-edition-title">${r(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Bt(t,e){if(!Array.isArray(t)||!t.length)return"";const n=String(e||""),s=t.filter(u=>{if(!u||typeof u!="object")return!1;const c=String(u.note||u.update_note||"").trim();return c?!n.includes(c):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(u=>{const c=String(u.note||u.update_note||"").trim(),o=u.updated_at||u.at||"",h=o?L(o):"",a=h?`\u5F8C\u7E8C\u9032\u5C55\u30FB${h}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${r(a)}</span></div>
            <div class="topic-perspective-content">${D(c,"topic-para")||`<p class="topic-para">${r(c)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}const Nt=100,me=40,fe=new Set(["youtube","ptt","plurk","bahamut","dcard","threads"]),Pt=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.ptt.cc","ptt.cc","www.plurk.com","plurk.com","forum.gamer.com.tw","www.dcard.tw","dcard.tw","www.threads.net","threads.net","www.threads.com","threads.com"]),ge={youtube:{fallbackLabel:"YouTube",pillClass:"tone-2"},ptt:{fallbackLabel:"PTT",pillClass:"tone-1"},plurk:{fallbackLabel:"Plurk \u5657\u6D6A",pillClass:"tone-3"},bahamut:{fallbackLabel:"\u5DF4\u54C8\u59C6\u7279",pillClass:"tone-4"},dcard:{fallbackLabel:"Dcard",pillClass:"tone-5"},threads:{fallbackLabel:"Threads",pillClass:"tone-6"}},he=/^\/f\/[A-Za-z0-9_]+\/p\/\d{6,12}(?:#b\d+)?$/,be=/^\/(?:@[A-Za-z0-9._]{1,32}\/post\/[A-Za-z0-9_-]{6,32}|t\/[A-Za-z0-9_-]{6,32})\/?$/,ye=/^(?!localhost$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/,ve=/^\d{1,3}(?:\.\d{1,3}){3}$/;function $e(t,e="",n=""){if(!F(t))return!1;try{const s=new URL(String(t).trim());if(s.protocol!=="https:"||s.username||s.password)return!1;const l=s.hostname.toLowerCase();return e==="dcard"&&String(n||"").startsWith("Dcard \u8F49\u5F15")&&!Pt.has(l)?!(!l||ve.test(l)||!ye.test(l)||l.includes("bing.com")||l.includes("docomo.ne.jp")):!(!Pt.has(l)||e==="ptt"&&!s.pathname.startsWith("/bbs/")||e==="plurk"&&!s.pathname.startsWith("/p/")||e==="bahamut"&&(l!=="forum.gamer.com.tw"||!s.pathname.startsWith("/C.php"))||e==="dcard"&&!he.test(s.pathname+(s.hash||""))||e==="threads"&&!be.test(s.pathname))}catch{return!1}}function Ft(t,e){return`${String(t||"").trim().toLowerCase()}:${String(e||"").replace(/\s+/g," ").trim().slice(0,32)}`}function Dt(t,e={}){if(!Array.isArray(t)||!t.length)return"";const n=String(e.heading||"\u793E\u7FA4\u98A8\u5411").trim()||"\u793E\u7FA4\u98A8\u5411",s=String(e.ariaLabel||`${n}\uFF08\u539F\u6587\u7247\u6BB5\uFF09`).trim(),l=e.extraClass?` ${String(e.extraClass).trim()}`:"",u=e.excludeKeys instanceof Set?e.excludeKeys:new Set,c=[],o=new Set(u);for(const a of t){if(!a||typeof a!="object")continue;const m=String(a.platform||"").trim().toLowerCase();if(!fe.has(m))continue;const d=ge[m]||{fallbackLabel:"\u793E\u7FA4",pillClass:"tone-1"},g=String(a.source_label||d.fallbackLabel).trim().slice(0,28),v=String(a.url||"").trim();if(!$e(v,m,g))continue;let $=String(a.excerpt||"").replace(/\s+/g," ").trim();if(!$)continue;let k=!!a.truncated;$.length>Nt&&($=$.slice(0,Nt).trimEnd(),k=!0);const p=Ft(m,$);if(o.has(p))continue;o.add(p);const f=String(a.author||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/\s+/g," ").trim().replace(/[:：]+$/,"").trim().slice(0,36),y=String(a.title||"").replace(/\s+/g," ").trim().slice(0,80);if(c.push({platform:m,pillClass:d.pillClass,sourceLabel:g,author:f,excerpt:$,truncated:k,url:v,title:y}),c.length>=me)break}if(!c.length)return"";const h=c.map(a=>{const m=a.truncated?`<a class="community-comment-ellipsis" href="${r(a.url)}" target="_blank" rel="noopener noreferrer" title="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u9EDE\u64CA\u524D\u5F80\u539F\u7AD9\u67E5\u770B\u5B8C\u6574\u7559\u8A00" aria-label="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u524D\u5F80\u539F\u7AD9\u67E5\u770B">\u2026</a>`:"",d=a.author?`<strong class="community-comment-author">${r(a.author)}\uFF1A</strong>`:"",g=a.title?`${a.sourceLabel}\uFF5C${a.title}`:a.sourceLabel;return`
          <li class="community-comment-item">
            <div class="community-comment-meta">
              <span class="soft-pill ${a.pillClass} community-comment-source" title="${r(g)}">${r(a.sourceLabel)}</span>
              <a class="community-comment-origin" href="${r(a.url)}" target="_blank" rel="noopener noreferrer" title="${r(g)}">\u67E5\u770B\u539F\u6587 \u2197</a>
            </div>
            <p class="community-comment-text">${d}${r(a.excerpt)}${m}</p>
          </li>
        `}).join("");return`
      <section class="community-comments-panel${l}" aria-label="${r(s)}">
        <div class="community-comments-head">
          <h4 class="detail-subheading community-comments-heading">${r(n)}\uFF08${c.length}\uFF09</h4>
        </div>
        <ul class="community-comments-list">${h}</ul>
      </section>
    `}function X(t){const e=Number(t);return!Number.isFinite(e)||e<0?"\u2014":e>=1024?`${(e/1024).toFixed(2)} GB`:`${e.toFixed(1)} MB`}function we(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function Rt(){const t=document.getElementById("metric-articles"),e=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),l=document.getElementById("metric-monthly-tokens"),u=document.getElementById("metric-monthly-note"),c=we();if(!t&&!c)return;const o=i.systemStatus,h=te(Date.now(),o?.daily_reset_hour??o?.quota_reset_hour??0);if(t)if(!o)t.textContent="\u2014",e&&(e.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${h.resetLabel}`),l&&(l.textContent="0 tokens"),u&&(u.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${h.resetLabel}`);else{const a=o.latest_edition||{},m=Number.isFinite(Number(o.edition_total_count))?Number(o.edition_total_count):(i.articles||[]).filter(A=>A&&Y(A)==="edition").length,d=Date.now()-864e5;let g=0,v=0;for(const A of i.articles||[]){if(!A)continue;const H=new Date(A.published_at||"").getTime();Number.isFinite(H)&&H>=d&&(Y(A)==="edition"?g+=1:v+=1)}const $=Array.isArray(o.recent_editions)?o.recent_editions:[],k=A=>String(A?.cycle_date||A?.date||"").trim(),p=$.filter(A=>A&&k(A)===h.cycleYYMMDD),f=p.reduce((A,H)=>A+Number(H.total_tokens||0),0),y=o.daily_usage&&typeof o.daily_usage=="object"?o.daily_usage[h.cycleYYMMDD]:void 0,S=y!==void 0&&Number.isFinite(Number(y))?Math.max(Number(y),f):p.length?f:0,w=$.filter(A=>A&&k(A).startsWith(`${h.cycleYM}/`)),T=w.reduce((A,H)=>A+Number(H.total_tokens||0),0),E=o.monthly_usage&&typeof o.monthly_usage=="object"?o.monthly_usage[h.cycleYM]:void 0,I=E!==void 0&&Number.isFinite(Number(E))?Math.max(Number(E),T):w.length?T:0;if(t.textContent=`${m} \u7BC7`,e&&(e.textContent=`${g} / ${v}`),n&&(n.textContent=`${Number(S||0).toLocaleString()} tokens`),s){const A=o.updated_at||a.generated_at;s.textContent=A?`\u672C\u65E5\u7528\u91CF\uFF08${h.resetLabel}\uFF09\xB7 ${L(A)}`:`\u672C\u65E5\u7528\u91CF\uFF08${h.resetLabel}\uFF09`}l&&(l.textContent=`${Number(I||0).toLocaleString()} tokens`),u&&(u.textContent=`\u672C\u6708\u7528\u91CF\uFF08${h.cycleYM} \xB7 ${h.resetLabel}\uFF09`)}if(c){const a=o?.storage||{},d=String(a.mode||"").trim().toLowerCase()==="local_json",g=i.githubMeta,v=Number(a.quota_mb??a.total_mb??o?.repo_quota_mb??Lt),$=Number.isFinite(v)&&v>0?v:Lt,k=g&&typeof g.usedMb=="number"&&Number.isFinite(g.usedMb)?g.usedMb:Number(a.used_mb??o?.repo_used_mb??NaN);if(Number.isFinite(k)&&k>=0){const E=Math.min($,k),I=Math.max(0,$-E),A=Math.min(100,Math.max(0,E/$*100));c.sourceEl.textContent=g?.fullName?`GitHub \xB7 ${g.fullName}`:d?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${X(E)}\uFF08${A.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${X(I)}\uFF08\u57FA\u6E96 ${X($)}\uFF09`,c.fillEl.style.width=`${A.toFixed(1)}%`,c.trackEl.setAttribute("aria-valuenow",A.toFixed(1))}else c.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:d?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",c.figuresEl.textContent=d?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${X($)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${X($)}\uFF09`,c.fillEl.style.width="0%",c.trackEl.setAttribute("aria-valuenow","0");const p=o?.updated_at||o?.latest_edition?.generated_at||g?.pushedAt||g?.updatedAt,f=p?L(p):"\u2014",y=o?.last_github_sync_at||g?.pushedAt||"",S=y?L(y):"\u5F85\u6BCF\u65E5\u540C\u6B65",w=String(a.retention_policy||o?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),T=String(o?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d||!i.githubRepo&&!g&&!o?.last_github_sync_at?c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${f} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${w}`:c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${f} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${w} \xB7 \u914D\u984D\uFF1A${T}`}}function Ne(t,e){const n=r(t?.label||e),s=Array.isArray(t?.points)?t.points.map(u=>String(u||"").trim()).filter(Boolean):[],l=s.length?`<ul>${s.map(u=>`<li>${D(u,"side-point-para")||r(u)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${l}</div>`}function jt(){return`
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
    `}function Ot(t,e=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null;let s=Z(t);const l=St(t);if(n&&!n.isPrimarySource&&l&&F(l.url)){const w=l.url.replace(/\/+$/,"").toLowerCase();s.some(E=>String(E.url||"").replace(/\/+$/,"").toLowerCase()===w)||(s=[{publisherId:l.publisherId||"",source:l.publisher||"\u4E3B\u8981\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:l.url},...s])}const u=wt(t.perspectives),c=zt(u,"\u89C0\u9EDE\u6574\u7406"),o=s.length?`<div class="related-report-list">${s.map(w=>ft(w)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',h=Q(t),a=ut(h),m=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,d=`
      <div class="story-tag-actions-row">
        ${a}
        <div class="story-inline-actions">
          ${m}
          ${e}
        </div>
      </div>
    `,g=ue(t.previous_edition),v=D(t.background,"story-paragraph"),$=Bt(t.updates,t.background),k=D(t.notice,"notice-paragraph"),p=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(t):"",f=new Set((Array.isArray(t.community_comments)?t.community_comments:[]).filter(w=>w&&typeof w=="object").map(w=>Ft(w.platform,w.excerpt))),y=Dt(t.community_comments,{heading:"\u793E\u7FA4\u98A8\u5411",ariaLabel:"\u793E\u7FA4\u98A8\u5411\uFF08\u539F\u6587\u7247\u6BB5\uFF09"}),S=Dt(t.followup_comments,{heading:"\u7DB2\u53CB\u71B1\u8A55",ariaLabel:"\u7DB2\u53CB\u71B1\u8A55\uFF08\u7E8C\u5831\u539F\u6587\u7247\u6BB5\uFF09",extraClass:"community-comments-panel--followup",excludeKeys:f});return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${d}
        ${g}
        ${v?`<div class="story-background">${v}</div>`:""}
        ${$}
        ${c}
        ${k?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${k}</aside>`:""}
        ${y}
        ${S}
        ${p}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${o}
        </section>
      </div>
    `}function Se(){if(!b.storyList)return;const t=typeof nt=="function"?nt():i.siteConfig?.brand||{},e=Array.isArray(t.pipeline_steps)&&t.pipeline_steps.length?t.pipeline_steps:ie,n=Array.isArray(t.credits)&&t.credits.length?t.credits:re,s=e.map((o,h)=>`<span class="pipeline-step">${r(o)}</span>${h<e.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),l=n.map(o=>o.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${r(o.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${r(o.name)}</strong>
              <span class="about-item-sub">${r(o.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:F(o.url)?`
        <a class="about-item-card" href="${r(o.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${r(o.name)}</strong>
            <span class="about-item-sub">${r(o.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `:`
        <div class="about-item-card">
          <div class="about-item-main">
            <strong class="about-item-title">${r(o.name)}</strong>
            <span class="about-item-sub">${r(o.role)}</span>
          </div>
        </div>
      `).join(""),u=typeof Mt=="function"?Mt():[],c=u.length?u.map(o=>F(o.url)?`
      <a class="about-item-card about-item-card--rss" href="${r(o.url)}" target="_blank" rel="noopener noreferrer" title="${r(`${o.name} \u2014 ${o.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?z(o.tag,"badge"):""}
            <strong class="about-item-title">${r(o.name)}</strong>
          </div>
          <span class="about-item-url">${r(o.url)}</span>
        </div>
        <span class="about-item-arrow" aria-hidden="true">\u2197</span>
      </a>`:`
      <div class="about-item-card about-item-card--rss">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?z(o.tag,"badge"):""}
            <strong class="about-item-title">${r(o.name)}</strong>
          </div>
        </div>
      </div>`).join(""):'<p class="muted">\u6B63\u5728\u8F09\u5165\u516C\u958B\u5A92\u9AD4\u4F86\u6E90\u8A3B\u518A\u8868\u2026</p>';b.storyList.innerHTML=`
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
    `,Rt()}function Ae(t,e){const n=new Date(t||"");if(Number.isNaN(n.getTime())){const m=i.editionDateYYMMDD||lt();return{key:m,label:m,level:"day"}}const s=typeof st=="function"?st():"Asia/Taipei",l=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),u=Object.fromEntries(l.formatToParts(n).map(m=>[m.type,m.value])),c=Number(u.year),o=Number(u.month),h=Number(u.day),a=Jt[new Date(Date.UTC(c,o-1,h)).getUTCDay()]||"";if(e==="year")return{key:`${c}`,label:`${c} \u5E74`,level:"year"};if(e==="month")return{key:`${c}-${o}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708`,level:"month"};if(e==="week"){const m=Math.ceil((h+new Date(Date.UTC(c,o-1,1)).getUTCDay())/7);return{key:`${c}-${o}-W${m}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708 \u7B2C ${m} \u9031`,level:"week"}}return{key:`${c}-${o}-${h}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708 ${String(h).padStart(2,"0")} \u65E5\uFF08${a}\uFF09`,level:"day"}}function ke(){if(!b.storyList)return;if(!i.feedsLoaded){b.storyList.innerHTML=rt(5);return}const t=xt();if(!t.length){b.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',b.zoomHint&&(b.zoomHint.textContent="");return}const e=t.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?t.filter(p=>p.weight>=n):t,l=!1;if(!s.length){const p=Math.max(...t.map(y=>y.weight)),f=new Set([...t].sort((y,S)=>S.weight-y.weight).slice(0,Math.min(3,e)).filter(y=>y.weight>=p*.85).map(y=>y.id));s=t.filter(y=>f.has(y.id)),l=!0}if(b.zoomHint){const p=e-s.length;n===0?b.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:l?b.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${e} \u500B\u7BC0\u9EDE`:b.zoomHint.textContent=p>0?`\u986F\u793A ${s.length} / ${e} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const u=s.length,c=Math.max(36,Number(i.visibleTimelineCount)||36),o=s.slice(0,c),h=u>o.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,a=t[e-1],m=typeof st=="function"?st():"Asia/Taipei",d=a?.timestamp?(()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:m,year:"2-digit",month:"2-digit",day:"2-digit"}).formatToParts(new Date(a.timestamp)).map(f=>[f.type,f.value]));return tt(`${p.year}/${p.month}/${p.day}`)})():tt(i.editionDateYYMMDD||lt()),g=String(i.timelineExpandedFp||"").trim(),v=new Map;if(g)for(const p of i.articles||[]){const f=String(p?.fp||"").trim();f&&!v.has(f)&&v.set(f,p)}let $="";const k=o.map(p=>{const f=Ae(p.timestamp,i.timelineZoom),y=f.key!==$?($=f.key,`<div class="chronicle-stamp chronicle-stamp--${f.level}" role="heading" aria-level="3">${r(f.label)}</div>`):"",S=!!(g&&g===p.id),w=[`chronicle-item--tier-${p.tier}`,p.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",p.tier==="lg"?"chronicle-item--prominent":"",S?"chronicle-item--expanded":""].filter(Boolean).join(" "),T=[];p.inTopic&&T.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),p.isNewStage?T.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):p.updateCount>0&&T.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),p.outletCount>=3&&T.push(`<span class="chronicle-cue">${p.outletCount}\u6E90</span>`);const E=p.inTopic&&p.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${p.topicTitle}\uFF08\u6B0A\u91CD ${p.weight}\uFF09`:`${p.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${p.weight}\uFF09`;let I="";if(S){const M=v.get(p.id)||{fp:p.id,title:p.title,category:p.category,published_at:p.timestamp},C=i.detailCache.has(p.id)?i.detailCache.get(p.id):M,x=i.detailLoadingFp===p.id&&!i.detailCache.has(p.id),_=gt(C,p.id,{expanded:!0}),P=J(C.background||C.digest||C.summary||""),N=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(String(C.article_file||"").trim())&&!String(C.article_file||"").includes("..")?String(C.article_file).trim():"",V=x?`${P?`<p class="story-lead">${r(P)}</p>`:""}${jt()}`:Ot(C,_),Gt=Z(C).length;I=`
            <article class="chronicle-bubble-card is-hydrating-in" data-timeline-bubble-fp="${r(p.id)}" role="region" aria-label="${r(`${p.title} \u5167\u6587`)}">
              <div class="chronicle-bubble-header">
                <span class="chronicle-bubble-meta">${r(L(C.published_at||p.timestamp))} \u30FB ${Gt} \u5247\u4F86\u6E90</span>
                <div class="chronicle-bubble-actions">
                  <button type="button" class="chronicle-bubble-action" data-open-edition-fp="${r(p.id)}"${N?` data-open-edition-file="${r(N)}"`:""} title="\u65BC\u95B1\u8B80\u9801\u9762\u958B\u555F">\u5B8C\u6574\u95B1\u8B80</button>
                  <button type="button" class="chronicle-bubble-close" data-close-timeline-bubble="${r(p.id)}" aria-label="\u6536\u5408\u5167\u6587">\u6536\u5408 \xD7</button>
                </div>
              </div>
              <div class="chronicle-bubble-content">${V}</div>
              <div class="chronicle-bubble-footer">
                <button type="button" class="chronicle-bubble-close chronicle-bubble-close--footer" data-close-timeline-bubble="${r(p.id)}">\u6536\u5408\u5167\u6587 \u2191</button>
              </div>
            </article>
          `}const A=[],H=M=>{const C=String(M||"").trim();return/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(C)&&!C.includes("..")?C:""};for(const M of Array.isArray(p.nextStages)?p.nextStages:[]){const C=H(M.articleFile),x=M.publishedAt?L(M.publishedAt):"";A.push(`
            <li class="chronicle-subitem chronicle-subitem--next">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${r(M.fp)}"${C?` data-jump-timeline-file="${r(C)}"`:""} title="${r(`\u8DF3\u8F49\u81F3\u65B0\u968E\u6BB5\u6642\u9593\u9EDE\uFF1A${M.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--next">\u65B0\u968E\u6BB5</span>
                ${x?`<span class="chronicle-sub-time">${r(x)}</span>`:""}
                <span class="chronicle-sub-title">${r(M.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2197</span>
              </button>
            </li>
          `)}for(const M of Array.isArray(p.updates)?p.updates:[]){const C=M.updatedAt?L(M.updatedAt):"",x=String(M.note||"").replace(/\s+/g," ").trim(),_=x.length>48?`${x.slice(0,48)}\u2026`:x;A.push(`
            <li class="chronicle-subitem chronicle-subitem--update">
              <button type="button" class="chronicle-sub-link" data-open-from-timeline="${r(p.id)}" data-open-timeline-force="1" aria-expanded="${S?"true":"false"}" title="${r(x)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--update">\u7E8C\u5831</span>
                ${C?`<span class="chronicle-sub-time">${r(C)}</span>`:""}
                <span class="chronicle-sub-title">${r(_)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2192</span>
              </button>
            </li>
          `)}if(p.previousEdition&&p.previousEdition.fp){const M=p.previousEdition,C=H(M.articleFile),x=M.publishedAt?L(M.publishedAt):"";A.push(`
            <li class="chronicle-subitem chronicle-subitem--prev">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${r(M.fp)}"${C?` data-jump-timeline-file="${r(C)}"`:""} title="${r(`\u8DF3\u8F49\u81F3\u539F\u4E8B\u4EF6\u6642\u9593\u9EDE\uFF1A${M.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--prev">\u539F\u4E8B\u4EF6</span>
                ${x?`<span class="chronicle-sub-time">${r(x)}</span>`:""}
                <span class="chronicle-sub-title">${r(M.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2198</span>
              </button>
            </li>
          `)}const U=A.length?`<ul class="chronicle-sublist" aria-label="\u95DC\u806F\u6642\u9593\u9EDE\u8207\u7E8C\u5831">${A.join("")}</ul>`:"";return`
          ${y}
          <div class="chronicle-node-group${S?" chronicle-node-group--expanded":""}">
            <div class="chronicle-item ${w}" data-timeline-node-fp="${r(p.id)}">
              <div class="chronicle-meta-inline">
                <span class="chronicle-time">${r(L(p.timestamp))}</span>
                ${z(p.category,"chronicle-cat-pill")}
                ${T.join("")}
              </div>
              <button type="button" class="chronicle-link" data-open-from-timeline="${r(p.id)}" aria-expanded="${S?"true":"false"}" title="${r(E)}">${r(p.title)}</button>
            </div>
            ${I}
            ${U}
          </div>
        `}).join("");b.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${k}
        ${h?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${r(d)}</div>
      </div>
    `,pt()}function xe(t,e=[]){const n=[],s=new Map,l=h=>{for(const a of h){if(!a||!a.url)continue;const m=typeof vt=="function"?vt(a.url):String(a.url).replace(/\/+$/,"").toLowerCase();if(!m)continue;const d=s.get(m);if(d){(!d.title||d.title===d.url)&&a.title&&a.title!==a.url&&(d.title=a.title),(!d.publisherId&&a.publisherId||d.source==="\u65B0\u805E\u4F86\u6E90"&&a.source!=="\u65B0\u805E\u4F86\u6E90")&&(d.publisherId=a.publisherId||d.publisherId,d.source=a.source||d.source),!d.publishedAt&&a.publishedAt&&(d.publishedAt=a.publishedAt),!d.image&&a.image&&(d.image=a.image);continue}const g={...a};s.set(m,g),n.push(g)}};if(l(Z(t)),Array.isArray(e))for(const h of e)h&&typeof h=="object"&&l(Z(h));if(n.length)return n;const u=Array.isArray(t.recent_titles)?t.recent_titles.map(h=>String(h||"").trim()).filter(Boolean):[],c=Array.isArray(t.sources)?t.sources.map(h=>String(h||"").trim()).filter(Boolean):[],o=Array.isArray(t.publisher_ids)?t.publisher_ids.map(h=>String(h||"").trim()).filter(Boolean):[];return u.map((h,a)=>{const m=o[a]||c[a]||c[0]||"",d=typeof it=="function"?it(m,"",h):{id:"",displayName:m||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:d.id||o[a]||"",source:d.displayName||m||"\u5A92\u9AD4\u4F86\u6E90",title:h,url:"",publishedAt:""}})}function zt(t,e="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${r(e)}</h4>
        <div class="topic-perspectives-list">
          ${t.map(n=>{const s=String(n?.actor||"").trim(),l=Array.isArray(n?.points)?n.points.map(h=>String(h||"").trim()).filter(Boolean):[],u=s&&typeof W=="function"?W(s):"tone-0",c=s?`<div class="topic-perspective-actor"><span class="soft-pill ${u}">${r(s)}</span></div>`:"",o=l.length?l.map(h=>`<p class="topic-para">${r(h)}</p>`).join(""):"";return!c&&!o?"":`
                <div class="topic-perspective-row">
                  ${c}
                  ${o?`<div class="topic-perspective-content">${o}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function Ce(t){const e=D(t,"topic-para");return e?e.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function Te(t){return!Array.isArray(t)||!t.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${t.map(e=>{const n=Ce(e);return n?`<div class="topic-reflection-item">${n}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function Me(){if(!b.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){b.storyList.innerHTML=rt(4);return}const t=kt();if(!t.length){const o=!mt();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${o?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let e=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const o=t.findIndex((h,a)=>String(h.id||`topic-${a}`)===i.expandedTopicId);o>=e&&(e=o+4,i.visibleTopicCount=e)}const n=t.slice(0,e),s=t.length>n.length,l=n.map((o,h)=>{const a=String(o.id||`topic-${h}`),m=Number(o.report_count??o.hit_count??1),d=i.expandedTopicId===a,g=L(o.updated_at||o.created_at),v=`<time class="story-time">${r(g)}</time><span class="story-gradient-tag">${m} \u5247</span>`,$=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(o,a,"\u8B70\u984C",v):"";return`
          <button
            type="button"
            class="poker-topic-card ${d?"is-selected":""}"
            data-toggle-topic="${r(a)}"
            aria-expanded="${d?"true":"false"}"
          >
            ${$}
          </button>
        `}).join(""),u=t.find((o,h)=>String(o.id||`topic-${h}`)===i.expandedTopicId);let c="";if(u){const o=Q(u),h=u.issue_title||u.title||"\u672A\u547D\u540D\u8B70\u984C",a=u.summary||u.context||u.latest_observation||"",m=Number(u.report_count??u.hit_count??1),d=se(u),g=d?.fp&&(i.detailCache.get(d.fp)||(i.articles||[]).find(x=>String(x?.fp||"")===d.fp))||null,v=[String(u.edition_fp||u.article_fp||"").trim(),...Array.isArray(u.source_fps)?u.source_fps.map(x=>String(x||"").trim()):[]].filter(Boolean),$=[],k=new Set,p=x=>{if(!x||typeof x!="object")return;const _=String(x.fp||"").trim();_&&k.has(_)||(_&&k.add(_),$.push(x))};p(g);for(const x of v){const _=i.detailCache.get(x)||(i.articles||[]).find(P=>typeof $t=="function"?$t(P,x):String(P?.fp||"").trim()===x)||null;p(_)}const f=xe(u,$),y=u.perspectives??u.stances??u.viewpoints??null,S=ee(y),w=g?.perspectives?wt(g.perspectives):[],T=[],E=new Map;for(const x of[...S,...w]){const _=String(x?.actor||"").trim(),P=Array.isArray(x?.points)?x.points.map(N=>String(N||"").trim()).filter(Boolean):[];if(!(!_&&!P.length))if(_&&E.has(_)){const N=E.get(_);for(const V of P)N.points.includes(V)||N.points.push(V)}else{const N={actor:_,points:[...new Set(P)]};T.push(N),_&&E.set(_,N)}}const I=String(g?.background||"").trim(),A=I?D(I,"story-paragraph"):"",H=g?.updates?Bt(g.updates,I):"",U=Array.isArray(u.reflection)?u.reflection:[],M=f.length?`<div class="related-report-list">${f.map(x=>ft(x)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',C=ot(u.updated_at||u.created_at);c=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${r(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${m} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${C?` datetime="${r(C)}"`:""} itemprop="datePublished">${r(L(u.updated_at||u.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${r(h)}</h1>
          ${ut(o)}
          ${a?`<div class="story-background" itemprop="articleBody">${D(a,"story-paragraph")}</div>`:""}
          ${pe(d)}
          <div class="story-expanded-body topic-expanded-body">
            ${A?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${A}</div>${H}</section>`:""}
            ${zt(T,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${Te(U)}
            <div class="sources-panel">
              <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${f.length}\uFF09</span>
              ${M}
            </div>
          </div>
          <div class="story-footer">
            <button type="button" class="action-btn" data-toggle-topic="${r(i.expandedTopicId)}" aria-expanded="true">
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
    `,n}function Ee(t,e=[]){const n=[...Array.isArray(e)?e:[],...ne(t)];if(!n.length)return"";const s=new Set,l=[];for(const c of n){const o=String(c.url||"").replace(/\/+$/,"").toLowerCase();o&&!s.has(o)&&(s.add(o),l.push(c))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${l.slice(0,4).map(c=>ft({publisherId:c.publisherId||c.publisher_id||"",source:c.source||"\u76F8\u95DC\u5A92\u9AD4",title:c.title,url:c.url})).join("")}</div>`}function rt(t=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:t},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function Le(t,e){const n=yt(t),s=t.title||"\u672A\u547D\u540D\u9078\u8B80",l=L(t.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${r(e)}">
        <button type="button" class="digest-row-trigger" data-list-open="${r(e)}">
          ${z(n,"digest-cat-pill")}
          <span class="digest-row-title">${r(s)}</span>
          ${l?`<time class="digest-row-time story-time">${r(l)}</time>`:""}
        </button>
      </div>
    `}function gt(t,e,{expanded:n=!1}={}){const s=typeof et=="function"?et(t?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${r(e)}"
        ${s?`data-share-file="${r(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${r(t?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function ot(t){const e=String(t||"").trim();if(!e)return"";const n=new Date(e);return Number.isNaN(n.getTime())?"":n.toISOString()}function _e(t,e){const n=yt(t),s=Z(t).length,l=t.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",u=J(t.background),c=L(t.published_at),o=ot(t.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${r(e)}">
        <button type="button" class="edition-card-trigger" data-list-open="${r(e)}">
          <div class="edition-card-meta">
            ${z(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${c?`<time class="edition-card-time story-time"${o?` datetime="${r(o)}"`:""}>${r(c)}</time>`:""}
          </div>
          <span class="edition-card-title">${r(l)}</span>
          ${u?`<span class="edition-card-lead">${r(u)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${gt(t,e,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${r(e)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function ht(t){if(!t)return;const e=t.closest("[data-external-media-card]");if(t.hidden=!0,e){e.classList.add("is-fallback-card");const n=e.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=e.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function bt(t){if(t){for(const e of t.querySelectorAll("img[data-external-media-img]"))e.addEventListener("error",()=>ht(e),{once:!0}),e.addEventListener("load",()=>{(e.naturalWidth<=1||e.naturalHeight<=1)&&ht(e)},{once:!0}),e.complete&&e.naturalWidth===0&&ht(e);for(const e of t.querySelectorAll("img[data-cover-fp]"))e.addEventListener("error",()=>{e.hidden=!0;const s=e.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const e of t.querySelectorAll("img[data-cover-bg-fp]"))e.onerror=()=>{e.hidden=!0;const n=e.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)}}}function qt(t,e,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${r(e)}" ${e?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${r(t)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
            <span>\u6536\u5408</span>
          </button>
          <button type="button" class="action-btn reader-mode-toggle-btn reader-mode-exit-btn" data-toggle-reader-mode title="\u9000\u51FA\u7D14\u6DE8\u95B1\u8B80\u6392\u7248">
            <span>\u9000\u51FA\u95B1\u8B80</span>
          </button>
          ${s}
        </div>
        <button type="button" class="action-btn reading-nav-next" data-nav-story-fp="${r(n)}" ${n?"":"disabled"}>
          <span>\u4E0B\u4E00\u7BC7 \u2192</span>
        </button>
      </nav>
    `}function Ut(t,e,n="",s=""){const l=Y(t),u=window.TonerApp?.renderCoverSlotHtml,c=window.TonerApp?.renderExternalRelatedMediaHtml,o=gt(t,e,{expanded:!0});if(l==="digest"){const S=t.background||t.digest||t.summary||"",w=St(t),T=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(t):null,E=typeof c=="function"?c(t):"",I=D(S,"story-paragraph"),A=ut(Q(t)),H=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,U=L(t.published_at),M=ot(t.published_at),C=`<time class="story-time"${M?` datetime="${r(M)}"`:""} itemprop="datePublished">${r(U)}</time>`,x=typeof u=="function"?u(t,e,"\u9078\u8B80",C,{headingTag:"h1",itemprop:"headline"}):"",_=[];T&&!T.isPrimarySource&&w&&F(w.url)&&_.push({publisherId:w.publisherId||"",source:w.publisher||"\u539F\u59CB\u4F86\u6E90",title:t.title||"\u5831\u5C0E\u539F\u6587",url:w.url});const P=Ee(t,_),N=!E&&w&&F(w.url),V=Q(t).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${r(e)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${x}
          <div class="story-tag-actions-row${V?"":" is-tags-empty"}">
            ${A}
            <div class="story-inline-actions">
              ${H}
              ${o}
            </div>
          </div>
          ${I?`<div class="story-background story-digest-body" itemprop="articleBody">${I}</div>`:""}
          ${N||E||P?`
            <div class="story-footer--digest">
              ${N?de(w.url,w.publisher):""}
              ${E}
              ${P}
            </div>
          `:""}
          ${qt(e,n,s,o)}
        </article>
      `}const h=i.detailLoadingFp===e&&!i.detailCache.has(e),a=i.detailCache.has(e)?i.detailCache.get(e):t,m=!!i.editionDetailExpanded,d=Z(a).length,g=J(a.background),v=L(a.published_at),$=ot(a.published_at),k=`<time class="story-time"${$?` datetime="${r($)}"`:""} itemprop="datePublished">${r(v)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,p=typeof u=="function"?u(a,e,"",k,{headingTag:"h1",itemprop:"headline"}):"";let f="";h?f=`
        ${g?`<p class="story-lead" itemprop="articleBody">${r(g)}</p>`:""}
        ${jt()}
      `:m?f=Ot(a,o):g&&(f=`<p class="story-lead" itemprop="articleBody">${r(g)}</p>`);const y=i.highlightedFp===e;return`
      <article class="story-card list-active-card ${m&&!h?"is-expanded":""} ${y?"is-share-target":""} is-hydrating-in" data-fp="${r(e)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${p}
        ${f}
        ${qt(e,n,s,o)}
      </article>
    `}function q(t,e,n,s){let l=document.querySelector(t);!l&&s&&(l=document.createElement("meta"),l.setAttribute(e,n),document.head.appendChild(l)),l&&l.setAttribute("content",String(s||""))}function Ie(){const t=typeof nt=="function"?nt():i.siteConfig?.brand||{},e=String(t?.name||"Public News Excerpt Reader").trim(),n=String(t?.description||"").trim();let s="",l="",u=!1;if(i.view==="live"&&i.activeItemFp){const a=i.activeItemFp,m=i.detailCache.get(a)||(i.articles||[]).find((d,g)=>String(d?.fp||`item-${g}`)===a)||null;m&&m.title&&(s=String(m.title).trim(),l=J(m.background||m.digest||m.summary||"")||n,u=!0)}else if(i.view==="topics"&&i.expandedTopicId){const a=(i.topics||[]).find((m,d)=>String(m?.id||`topic-${d}`)===i.expandedTopicId);a&&(s=String(a.issue_title||a.title||"").trim(),l=J(a.summary||a.context||a.latest_observation||"")||n,u=!!s)}const c=b.introDashboard||document.getElementById("intro-dashboard"),o=b.introWeatherBlock||document.getElementById("intro-weather-block"),h=b.introEmergencyBlock||document.getElementById("intro-emergency-block");o&&o.setAttribute("role","complementary"),h&&h.setAttribute("role","complementary"),u&&s?(document.title=`${s}\uFF5C${e}`,document.documentElement.setAttribute("data-reader-article","true"),c&&c.setAttribute("role","complementary"),q('meta[property="og:type"]',"property","og:type","article"),q('meta[property="og:title"]',"property","og:title",s),l&&(q('meta[property="og:description"]',"property","og:description",l),q('meta[name="description"]',"name","description",l))):(document.title=e,document.documentElement.removeAttribute("data-reader-article"),c&&c.removeAttribute("role"),q('meta[property="og:type"]',"property","og:type","website"),q('meta[property="og:title"]',"property","og:title",e),n&&(q('meta[property="og:description"]',"property","og:description",n),q('meta[name="description"]',"name","description",n)))}function G(){if(!b.storyList)return;if(oe(),Ie(),b.editionHeading&&(b.editionHeading.textContent=Vt[i.view]||"\u65B0\u805E"),b.editionDate&&(b.editionDate.textContent=i.editionDateYYMMDD?tt(i.editionDateYYMMDD):tt(lt())),i.view==="about")return Se();if(i.view==="timeline")return ke();if(i.view==="topics"){const d=Me()||[];bt(b.storyList),pt();const g=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof g=="function"&&d.length){const v=new Map;d.forEach((p,f)=>{v.set(String(p.id||`topic-${f}`),p)});const $=p=>{const f=p?.getAttribute("data-toggle-topic")||"",y=v.get(f);!y||p.dataset.coverRequested==="1"||(p.dataset.coverRequested="1",g(y,f).then(S=>{if(!S||Array.isArray(S)&&!S.length||i.view!=="topics")return;const w=p.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,S,"",{isHero:!1})}))},k=[...b.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){j=new IntersectionObserver((p,f)=>{for(const y of p)y.isIntersecting&&(f.unobserve(y.target),$(y.target))},{rootMargin:"260px 0px",threshold:0});for(const p of k)j.observe(p)}else k.slice(0,8).forEach($)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){b.storyList.innerHTML=rt(6);return}const t=At();if(!t.length){const d=!mt();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const e=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(e){const d=t.findIndex((g,v)=>String(g.fp||`item-${v}`)===e);d>=n&&(n=d+6,i.visibleStoryCount=n)}const s=t.slice(0,n),l=t.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,u=document.body.classList.contains("is-focus-reading-mode"),c=[];let o=[];const h=()=>{o.length&&(c.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${o.join("")}</div>`),o=[])},a=new Map;if(u&&e){const d=t.findIndex((g,v)=>String(g.fp||`item-${v}`)===e);if(d>=0){const g=t[d];a.set(e,g);const v=d>0?t[d-1]:null,$=d<t.length-1?t[d+1]:null,k=v?String(v.fp||`item-${d-1}`):"",p=$?String($.fp||`item-${d+1}`):"";c.push(Ut(g,e,k,p))}else c.push(rt(1))}else s.forEach((d,g)=>{const v=String(d.fp||`item-${g}`);if(a.set(v,d),i.activeItemFp===v){h();const $=g>0?t[g-1]:null,k=g<t.length-1?t[g+1]:null,p=$?String($.fp||`item-${g-1}`):"",f=k?String(k.fp||`item-${g+1}`):"";c.push(Ut(d,v,p,f));return}Y(d)==="edition"?(h(),c.push(_e(d,v))):o.push(Le(d,v))}),h(),l&&c.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');b.storyList.innerHTML=c.join(""),bt(b.storyList),pt();const m=[...b.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&m.length){j=new IntersectionObserver((g,v)=>{for(const $ of g){if(!$.isIntersecting)continue;v.unobserve($.target);const k=$.target.getAttribute("data-fp")||"",p=a.get(k);p&&(Y(p)==="edition"?_t(p,k):It(p,k))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const g of m){const v=g.getAttribute("data-fp")||"";v&&(g.classList.contains("edition-preview-card")?ct.has(v)||j.observe(g):d<16&&!dt.has(v)&&(d+=1,j.observe(g)))}}if(e){const d=t.findIndex((f,y)=>String(f.fp||`item-${y}`)===e),g=d>=0?t[d]:null,v=g&&i.detailCache.has(e)?i.detailCache.get(e):g,$=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;v&&typeof $=="function"&&$(v,e).then(f=>{if(!f||Array.isArray(f)&&!f.length||i.activeItemFp!==e)return;const S=b.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(e)}"]`)?.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,f,"",{isHero:!0})});const k=d>0?t[d-1]:null,p=d>=0&&d<t.length-1?t[d+1]:null;for(const[f,y]of[[p,d+1],[k,d-1]]){if(!f)continue;const S=String(f.fp||`item-${y}`);Y(f)==="edition"?_t(f,S):It(f,S)}}}function He(t){switch(t){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function at(t){t&&(t.removeAttribute("role"),t.removeAttribute("tabindex"),t.removeAttribute("aria-expanded"),t.removeAttribute("aria-label"))}function Wt(){const t=b.introEmergencyBlock,e=b.introEmergencyList,n=b.introEmergencyMeta,s=b.introEmergencyToggle,l=b.introEmergencyControls,u=b.introEmergencyCats,c=b.introEmergencyExpiredToggle;if(!t||!e)return;const o=(typeof K=="function"?K():i.siteConfig)?.frontend?.alerts||{};if(o.enabled===!1){t.hidden=!0;return}t.hidden=!1;const h=String(o.source_name||"").trim();if(!i.introEmergencyLoaded){t.classList.add("is-collapsed"),t.classList.remove("is-clickable"),at(t),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),l&&(l.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const a=i.introEmergencyError;if(a){t.classList.remove("is-collapsed","is-clickable"),at(t);const f=a.timestamp?L(a.timestamp):"";n&&(n.textContent=f?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${f}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),l&&(l.hidden=!0),e.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${r(a.message||`${h||"\u793A\u8B66"} ${a.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${r(`[ERROR LOG] ${a.timestamp||""}
URL: ${a.url||""}
Detail: ${a.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const m=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],d=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],g=m.filter(f=>f.isExpired).length;if(!i.introEmergencyExpanded){const f=m.length>0;if(t.classList.add("is-collapsed"),t.classList.toggle("is-clickable",f),f?(t.setAttribute("role","button"),t.setAttribute("tabindex","0"),t.setAttribute("aria-expanded","false"),t.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):at(t),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),l&&(l.hidden=!0),!d.length){n&&(n.textContent=g>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${g} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),e.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const y=d.length,w=((Number(i.introEmergencyTickerIdx)||0)%y+y)%y;i.introEmergencyTickerIdx=w;const T=d[w],E=T.summary||T.title||"";n&&(n.textContent=y>1?`\u751F\u6548\u4E2D ${y} \u5247 \xB7 ${w+1}/${y} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),e.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${y>1?"is-flipping":""}" data-ticker-index="${w}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${r(T.category)}</span>
            <p class="intro-emergency-ticker-summary">${r(E)}</p>
          </div>
        </div>
      `;return}t.classList.remove("is-collapsed","is-clickable"),at(t);const v=i.introEmergencyShowExpired?m:d,$=[];for(const f of v){const y=String(f?.category||"").trim();y&&!$.includes(y)&&$.push(y)}i.introEmergencyCategory!=="all"&&!$.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const k=typeof Ct=="function"?Ct():d,p=i.introEmergencyUpdatedAt?L(i.introEmergencyUpdatedAt):"";if(n){const f=h?`${h} `:"",y=d.length?`${f}\u751F\u6548\u4E2D ${d.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=p?`${y} \xB7 \u66F4\u65B0 ${p}`:y}if(l){const f=m.length>0;if(l.hidden=!f,f){if(u){const y=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...$.map(S=>({value:S,label:`${S}\uFF08${v.filter(w=>w.category===S).length}\uFF09`}))];u.innerHTML=y.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${r(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${r(S.label)}</button>`).join("")}c&&(c.hidden=g===0,c.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),c.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${g}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!k.length){const f=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let y="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";f&&v.length>0?y="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&g>0&&(y=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${g} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),e.innerHTML=`<div class="intro-emergency-empty">${r(y)}</div>`;return}e.innerHTML=k.map(f=>{const y=f.updatedAt?`\u66F4\u65B0 ${L(f.updatedAt)}`:"",S=[f.author||f.source,y].filter(Boolean),w=f.effectiveStr||f.effective||"",T=f.expiresStr||f.expires||"",E=w&&T?`${w} \uFF5E ${T}`:w?`${w} \u8D77`:T?`\u81F3 ${T}`:"",I=f.cap_url||f.url||"",H=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(I)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",U=I&&F(I)?`<a class="intro-emergency-link" href="${r(I)}" target="_blank" rel="noopener noreferrer">${H}</a>`:"";return`
          <div class="intro-emergency-item ${f.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${r(f.category)}</span>
              ${f.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${r(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${r(f.title)}</h3>
            ${E?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${r(E)}</p>`:""}
            ${f.summary?`<p class="intro-emergency-summary">${r(f.summary)}</p>`:""}
            ${U}
          </div>
        `}).join("")}function Yt(){const t=b.introWeatherBlock||document.getElementById("intro-weather-block"),e=b.introWeatherGrid,n=b.introWeatherMeta,s=b.introWeatherNote;if(!e)return;const l=(typeof K=="function"?K():i.siteConfig)?.frontend?.weather||{},u=Array.isArray(l.locations)&&l.locations.length>0;if(l.enabled===!1||!u){t&&(t.hidden=!0);return}t&&(t.hidden=!1);const c=String(l.region_label||(typeof K=="function"?K():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",o=String(l.source_label||"Open-Meteo").trim()||"Open-Meteo",h=String(l.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${c}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),a=i.introWeather;if(!a||!Array.isArray(a.days)||!a.days.length){if(n&&(n.textContent=`${o} \xB7 ${c}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){e.innerHTML=Array.from({length:7},(m,d)=>`
          <div class="intro-weather-day is-skeleton ${d===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}e.innerHTML=`<div class="intro-weather-empty">${r(h)}</div>`;return}n&&(n.textContent=`${a.regionLabel||c} \xB7 ${a.source||o}`),s&&(a.summaryNote?(s.hidden=!1,s.textContent=a.summaryNote):(s.hidden=!0,s.textContent="")),e.innerHTML=a.days.slice(0,7).map(m=>{const d=Number.isFinite(Number(m.tempLow))&&Number.isFinite(Number(m.tempHigh))?`${m.tempLow}\xB0\u2013${m.tempHigh}\xB0`:"\u2014",g=Number.isFinite(Number(m.popMax))?`\u964D\u96E8 ${m.popMax}%`:"";return`
          <div class="intro-weather-day ${m.isToday?"is-today":""}">
            <span class="intro-weather-wd">${r(m.weekday||"")}</span>
            <span class="intro-weather-date">${r(m.dateLabel||m.date||"")}</span>
            ${He(m.icon)}
            <span class="intro-weather-cond">${r(m.condition||"")}</span>
            <span class="intro-weather-temp">${r(d)}</span>
            ${g?`<span class="intro-weather-pop">${r(g)}</span>`:""}
          </div>
        `}).join("")}function Zt(){const t=b.introSummaryBody,e=b.introSummaryMeta,n=b.introSummaryToggle,s=b.introSummaryFoot||document.getElementById("intro-summary-foot");if(!t)return;const l=i.introSummary;if(!l){if(e&&(e.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){t.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}t.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(e){const m=l.updated_at?` \xB7 ${L(l.updated_at)}`:"";e.textContent=`${l.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${m}`}const u=Array.isArray(l.highlights)?l.highlights:[],c=Array.isArray(l.full_sections)?l.full_sections:[],o=c.length>0;s&&(s.hidden=!o),n&&(n.hidden=!o,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const h=u.length?`<ul class="intro-summary-highlights">${u.slice(0,3).map(m=>`
          <li class="intro-summary-highlight-item">
            ${z(m.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${r(m.text||m.summary||"")}</span>
          </li>`).join("")}</ul>`:"",a=o?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${c.map(m=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${z(m.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${r(m.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${r(m.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";t.innerHTML=`
      <p class="intro-summary-lead">${r(l.lead_summary||"")}</p>
      ${h}
      ${a}
    `}function Kt(){const t=b.introFocusList,e=b.introFocusMeta;if(!t)return;if(!i.introFocusLocked){if(e&&(e.textContent="\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),t.dataset.focusRenderKey==="skeleton")return;t.dataset.focusRenderKey="skeleton",t.innerHTML=Array.from({length:4},()=>`
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");return}const n=typeof Tt=="function"?Tt(4):[],s=n.length?`items:${n.map(c=>`${c.fp}|${c.title}|${c.category}|${c.outletCount}`).join("||")}`:"empty";if(e&&(e.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u7CBE\u9078"),t.dataset.focusRenderKey===s)return;if(t.dataset.focusRenderKey=s,!n.length){O&&(O.disconnect(),O=null),t.innerHTML='<div class="intro-focus-empty">\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const l=window.TonerApp?.renderGradientCoverCardHtml,u=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(t.innerHTML=n.map(c=>{const o=c.sourceItem||c,h=c.publishedAt?L(c.publishedAt):"",a=[];h&&a.push(`<time class="story-time">${r(h)}</time>`),c.outletCount>0&&a.push(`<span class="story-gradient-tag">${c.outletCount} \u5247</span>`);const m=a.join(""),d=typeof l=="function"?l(o,c.fp,c.category||"\u7126\u9EDE",m):`
              <div class="story-gradient-cover" data-gradient-cover-fp="${r(c.fp)}">
                <div class="story-gradient-cover-head">
                  <div class="story-gradient-head-left">
                    <span class="story-gradient-tag">${r(c.category||"\u7126\u9EDE")}</span>
                  </div>
                  <div class="story-gradient-head-right">${m}</div>
                </div>
                <div class="story-gradient-cover-title">${r(c.title)}</div>
              </div>
            `;return`
          <button type="button" class="intro-focus-card" data-intro-focus-fp="${r(c.fp)}">
            ${d}
          </button>
        `}).join(""),bt(t),O&&(O.disconnect(),O=null),typeof u=="function"){const c=new Map;n.forEach(a=>{const m=String(a.fp||"").trim();m&&c.set(m,a)});const o=a=>{const m=a?.getAttribute("data-intro-focus-fp")||"",d=c.get(m);if(!d||a.dataset.coverRequested==="1")return;a.dataset.coverRequested="1";const g=d.sourceItem||d;u(g,m).then(v=>{if(!v||Array.isArray(v)&&!v.length)return;const $=a.querySelector(".story-gradient-cover");$&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover($,v,"",{isHero:!1})})},h=[...t.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&h.length){O=new IntersectionObserver((a,m)=>{for(const d of a)d.isIntersecting&&(m.unobserve(d.target),o(d.target))},{rootMargin:"280px 0px",threshold:0});for(const a of h)O.observe(a)}else h.forEach(o)}}function Be(){Wt(),Yt(),Zt(),Kt(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:le,syncNavUI:ce,updateTabIndicator:Ht,renderDashboard:Rt,renderStories:G,renderIntroDashboard:Be,renderIntroEmergencyBlock:Wt,renderIntroWeatherBlock:Yt,renderIntroSummaryBlock:Zt,renderIntroFocusBlock:Kt})})();
