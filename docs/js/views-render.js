(()=>{const{VIEW_LABELS:Ve,WEEKDAY_LABELS:Je,state:i,els:b,isCategoryEnabled:Xe,saveStoredPrefs:Qe,escapeHtml:r,formatParagraphsHtml:D,isSafeHttpUrl:q,getCategory:ve,getSoftToneClass:Z,getTags:Q,getContentType:K,buildShortLead:J,formatTime:E,formatFullEditionDate:ee,getTaipeiTodayYYMMDD:le,getResetAnchorInfo:et,normalizeSourceUrlKey:$e,articleMatchesFp:we,normalizeSources:G,normalizeStructuredPerspectives:Se,parseTopicPerspectives:tt,getDigestLink:Ae,getRelatedNewsLinks:nt,findGeneratedEdition:st,getFilteredArticles:ke,getLongTermTopics:xe,getTimelineNodes:Ce,getFilteredEmergencyAlerts:Te,getIntroFocusItems:Me,normalizeSafeArticleFile:te,getSiteConfig:V,getSiteBrand:ne,getSiteTimezone:se,getCoreRssPublishers:Le,resolvePublisherInfo:ie,resolvePublisherDisplayName:Ee}=window.TonerApp,_e=1024,it=["RSS / Search Ingestion","Deduplication & Routing","AI Neutralization","Branch / Local Archive","Static Reader"],rt=[{name:"Bing / Google News RSS",role:"Public news discovery",url:"https://www.bing.com/",anchorTarget:""},{name:"Gemini API",role:"Neutral summarization & perspectives",url:"https://ai.google.dev/",anchorTarget:""},{name:"Open-Meteo",role:"Optional regional weather forecast",url:"https://open-meteo.com/",anchorTarget:""},{name:"Public Newsrooms",role:"Jump to configured RSS sources",url:"#about-media-rss-section",anchorTarget:"about-media-rss-section"}];let B=null,R=null,j=null,O=null;const ce=new Set,de=new Set;function ot(){R&&(R.disconnect(),R=null),j&&(j.disconnect(),j=null)}function pe(){const e=document.getElementById("story-scroll-sentinel");!e||typeof IntersectionObserver!="function"||(R=new IntersectionObserver(t=>{t.some(n=>n.isIntersecting)&&(R&&(R.disconnect(),R=null),at())},{rootMargin:"420px 0px",threshold:0}),R.observe(e))}function at(){if(i.view==="live"){const e=ke(),t=Math.max(18,Number(i.visibleStoryCount)||18);if(e.length>t){i.visibleStoryCount=t+18,W();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:4}).then(n=>{n>0&&(i.visibleStoryCount=Math.max(t+18,Number(i.visibleStoryCount)||18),W())});return}if(i.view==="topics"){const e=xe(),t=Math.max(16,Number(i.visibleTopicCount)||16);e.length>t&&(i.visibleTopicCount=t+16,W());return}if(i.view==="timeline"){const e=Math.max(36,Number(i.visibleTimelineCount)||36),t=Ce(),n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;if((n>0?t.filter(l=>l.weight>=n).length:t.length)>e){i.visibleTimelineCount=e+36,W();return}Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length&&typeof window.TonerApp?.loadMoreArchiveEditions=="function"&&window.TonerApp.loadMoreArchiveEditions({batchSize:6}).then(l=>{l>0&&(i.visibleTimelineCount=Math.max(e+36,Number(i.visibleTimelineCount)||36),W())})}}function Ie(e,t){if(!e||!t||ce.has(t)||typeof window.TonerApp?.preloadCoverForItem!="function")return;ce.add(t);const n=()=>{window.TonerApp.preloadCoverForItem(e,t,{priority:"low",isHero:!0})};typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1500}):setTimeout(n,180)}function He(e,t){if(!e||!t||de.has(t))return;const n=window.TonerApp?.prepareCoverCandidates||window.TonerApp?.resolveCoverPhotoCandidates;if(typeof n!="function")return;de.add(t);const s=()=>{n(e,t)};typeof requestIdleCallback=="function"?requestIdleCallback(s,{timeout:1800}):setTimeout(s,220)}function U(e,t=""){const n=String(e||"").trim();return n?`<span class="${["soft-pill",typeof Z=="function"?Z(n):"tone-0",t].filter(Boolean).join(" ")}">${r(n)}</span>`:""}function ue(e){return e.length?`<div class="tag-row">${e.map(t=>U(`#${t}`,"tag-chip")).join("")}</div>`:""}function Be(e){const t=!!(e&&typeof e=="object"&&e.immediate);if(!b.navInner)return;B||(B=b.navInner.querySelector(".pub-tab-indicator")||document.createElement("span"),B.className="pub-tab-indicator",B.setAttribute("aria-hidden","true"),B.parentElement||b.navInner.appendChild(B));const n=b.viewButtons.find(u=>u.getAttribute("data-view")===i.view);if(!n)return;const s=Math.max(0,Math.round(n.offsetLeft+10)),l=Math.max(16,Math.round(n.offsetWidth-20));if(t){B.classList.add("is-repositioning"),B.style.setProperty("--indicator-w",`${l}px`),B.style.setProperty("--indicator-x",`${s}px`),B.offsetWidth,B.classList.remove("is-repositioning");return}B.style.setProperty("--indicator-w",`${l}px`),B.style.setProperty("--indicator-x",`${s}px`)}function lt(){document.documentElement.setAttribute("data-theme",i.theme),document.documentElement.setAttribute("data-font",i.font),document.documentElement.setAttribute("data-text-size",i.textSize);const e=document.getElementById("theme-color-meta");e&&e.setAttribute("content",i.theme==="dark"?"#151619":"#f7f5f0");for(const t of b.prefButtons){const n=t.getAttribute("data-pref"),s=t.getAttribute("data-value"),l=n==="theme"&&i.theme===s||n==="font"&&i.font===s||n==="text-size"&&i.textSize===s;t.setAttribute("aria-pressed",l?"true":"false")}Qe({theme:i.theme,font:i.font,textSize:i.textSize}),i.view==="live"&&W()}function me(){const e=i.defaultCategoryList||[];return e.length?e.every(t=>i.activeCategories.has(t)):!0}function ct(){const e=i.view==="about",t=me();for(const n of b.viewButtons)n.setAttribute("aria-current",n.getAttribute("data-view")===i.view?"true":"false");b.catAllButton&&(b.catAllButton.setAttribute("aria-pressed",t?"true":"false"),b.catAllButton.classList.toggle("is-active",t));for(const n of b.catButtons){const s=String(n.getAttribute("data-cat")||"").trim(),l=!t&&Xe(s);n.setAttribute("aria-pressed",l?"true":"false"),n.classList.toggle("is-active",l)}b.categoryBar&&(b.categoryBar.hidden=e),b.controlsWrap&&(b.controlsWrap.hidden=e),b.zoomBar&&(b.zoomBar.hidden=i.view!=="timeline");for(const n of b.zoomButtons)n.setAttribute("aria-pressed",n.getAttribute("data-zoom")===i.timelineZoom?"true":"false");requestAnimationFrame(Be)}function dt(e,t){if(!q(e))return"";const s=`\u8A2A\u554F${(typeof Ee=="function"?Ee(t,{fallbackUrl:e,fallback:"\u539F\u7AD9"}):String(t||"\u539F\u7AD9").trim())||"\u539F\u7AD9"}\u95B1\u8B80\u5168\u6587 \u2197`;return`<a class="visit-source-btn" href="${r(e)}" target="_blank" rel="noopener noreferrer">${r(s)}</a>`}function fe(e){const t=q(e.url)?e.url:"",n=typeof ie=="function"?ie({publisher_id:e.publisherId||e.publisher_id,canonical_publisher:e.canonical_publisher,source:e.source,publisher:e.publisher,title:e.title,url:e.url},e.url||"",e.title||""):null,s=String(n?.displayName||e.source||"\u65B0\u805E\u4F86\u6E90").trim()||"\u65B0\u805E\u4F86\u6E90",l=String(e.title||t||"\u67E5\u770B\u5831\u5C0E").trim(),u=n?.id||e.publisherId||s,o=`
      <span class="related-report-pub soft-pill ${typeof Z=="function"?Z(u):"tone-0"}" title="${r(s)}">${r(s)}</span>
      <span class="related-report-title">${r(l)}</span>
    `;return t?`
        <a class="related-report-item" href="${r(t)}" target="_blank" rel="noopener noreferrer" title="${r(`${s}\uFF1A${l}`)}">
          ${o}
        </a>
      `:`
      <div class="related-report-item is-unlinked" title="${r(`${s}\uFF1A${l}`)}">
        ${o}
      </div>
    `}function pt(e){if(!e||!e.fp)return"";const t=typeof te=="function"?te(e.articleFile||e.article_file||""):"";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${r(e.fp)}" data-open-edition-fp="${r(e.fp)}"${t?` data-open-edition-file="${r(t)}"`:""} title="${r(e.title)}">
          <span class="topic-edition-badge">\u539F\u59CB\u5831\u5C0E</span>
          <span class="topic-edition-title">${r(e.title)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function ut(e){if(!e||typeof e!="object")return"";const t=String(e.fp||"").trim();if(!t)return"";const n=(i.articles||[]).find(h=>String(h?.fp||"").trim()===t)||null,s=String(e.title||n?.title||"\u67E5\u770B\u524D\u4E00\u968E\u6BB5\u5831\u5C0E").trim(),l=String(e.article_file||n?.article_file||"").trim(),u=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(l)&&!l.includes("..")?l:"",c=e.published_at?E(e.published_at):"",o=c?`\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7 ${c}`:"\u65B0\u968E\u6BB5\u30FB\u524D\u7BC7";return`
      <div class="topic-edition-jump-wrap">
        <a class="topic-edition-jump-link" href="#edition-${r(t)}" data-open-edition-fp="${r(t)}"${u?` data-open-edition-file="${r(u)}"`:""} title="${r(s)}">
          <span class="topic-edition-badge">${r(o)}</span>
          <span class="topic-edition-title">${r(s)}</span>
          <span class="topic-edition-arrow" aria-hidden="true">\u2192</span>
        </a>
      </div>
    `}function Ne(e,t){if(!Array.isArray(e)||!e.length)return"";const n=String(t||""),s=e.filter(u=>{if(!u||typeof u!="object")return!1;const c=String(u.note||u.update_note||"").trim();return c?!n.includes(c):!1});return s.length?`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">\u5F8C\u7E8C\u9032\u5C55</h4>
        <div class="topic-perspectives-list">${s.map(u=>{const c=String(u.note||u.update_note||"").trim(),o=u.updated_at||u.at||"",h=o?E(o):"",a=h?`\u5F8C\u7E8C\u9032\u5C55\u30FB${h}`:"\u5F8C\u7E8C\u9032\u5C55";return`
          <div class="topic-perspective-row">
            <div class="topic-perspective-actor"><span class="soft-pill tone-0">${r(a)}</span></div>
            <div class="topic-perspective-content">${D(c,"topic-para")||`<p class="topic-para">${r(c)}</p>`}</div>
          </div>
        `}).join("")}</div>
      </div>
    `:""}const Pe=100,mt=40,ft=new Set(["youtube","ptt","plurk","bahamut","dcard","threads"]),Fe=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.ptt.cc","ptt.cc","www.plurk.com","plurk.com","forum.gamer.com.tw","www.dcard.tw","dcard.tw","www.threads.net","threads.net","www.threads.com","threads.com"]),gt={youtube:{fallbackLabel:"YouTube",pillClass:"tone-2"},ptt:{fallbackLabel:"PTT",pillClass:"tone-1"},plurk:{fallbackLabel:"Plurk \u5657\u6D6A",pillClass:"tone-3"},bahamut:{fallbackLabel:"\u5DF4\u54C8\u59C6\u7279",pillClass:"tone-4"},dcard:{fallbackLabel:"Dcard",pillClass:"tone-5"},threads:{fallbackLabel:"Threads",pillClass:"tone-6"}},ht=/^\/f\/[A-Za-z0-9_]+\/p\/\d{6,12}(?:#b\d+)?$/,bt=/^\/(?:@[A-Za-z0-9._]{1,32}\/post\/[A-Za-z0-9_-]{6,32}|t\/[A-Za-z0-9_-]{6,32})\/?$/,yt=/^(?!localhost$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/,vt=/^\d{1,3}(?:\.\d{1,3}){3}$/;function $t(e,t="",n=""){if(!q(e))return!1;try{const s=new URL(String(e).trim());if(s.protocol!=="https:"||s.username||s.password)return!1;const l=s.hostname.toLowerCase();return t==="dcard"&&String(n||"").startsWith("Dcard \u8F49\u5F15")&&!Fe.has(l)?!(!l||vt.test(l)||!yt.test(l)||l.includes("bing.com")||l.includes("docomo.ne.jp")):!(!Fe.has(l)||t==="ptt"&&!s.pathname.startsWith("/bbs/")||t==="plurk"&&!s.pathname.startsWith("/p/")||t==="bahamut"&&(l!=="forum.gamer.com.tw"||!s.pathname.startsWith("/C.php"))||t==="dcard"&&!ht.test(s.pathname+(s.hash||""))||t==="threads"&&!bt.test(s.pathname))}catch{return!1}}function De(e,t){return`${String(e||"").trim().toLowerCase()}:${String(t||"").replace(/\s+/g," ").trim().slice(0,32)}`}function Re(e,t={}){if(!Array.isArray(e)||!e.length)return"";const n=String(t.heading||"\u793E\u7FA4\u98A8\u5411").trim()||"\u793E\u7FA4\u98A8\u5411",s=String(t.ariaLabel||`${n}\uFF08\u539F\u6587\u7247\u6BB5\uFF09`).trim(),l=t.extraClass?` ${String(t.extraClass).trim()}`:"",u=t.excludeKeys instanceof Set?t.excludeKeys:new Set,c=[],o=new Set(u);for(const a of e){if(!a||typeof a!="object")continue;const m=String(a.platform||"").trim().toLowerCase();if(!ft.has(m))continue;const d=gt[m]||{fallbackLabel:"\u793E\u7FA4",pillClass:"tone-1"},g=String(a.source_label||d.fallbackLabel).trim().slice(0,28),v=String(a.url||"").trim();if(!$t(v,m,g))continue;let $=String(a.excerpt||"").replace(/\s+/g," ").trim();if(!$)continue;let A=!!a.truncated;$.length>Pe&&($=$.slice(0,Pe).trimEnd(),A=!0);const p=De(m,$);if(o.has(p))continue;o.add(p);const f=String(a.author||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/\s+/g," ").trim().replace(/[:：]+$/,"").trim().slice(0,36),y=String(a.title||"").replace(/\s+/g," ").trim().slice(0,80);if(c.push({platform:m,pillClass:d.pillClass,sourceLabel:g,author:f,excerpt:$,truncated:A,url:v,title:y}),c.length>=mt)break}if(!c.length)return"";const h=c.map(a=>{const m=a.truncated?`<a class="community-comment-ellipsis" href="${r(a.url)}" target="_blank" rel="noopener noreferrer" title="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u9EDE\u64CA\u524D\u5F80\u539F\u7AD9\u67E5\u770B\u5B8C\u6574\u7559\u8A00" aria-label="\u5F8C\u7E8C\u5167\u5BB9\u672A\u9001\u5165 AI \u7BE9\u9078\uFF0C\u524D\u5F80\u539F\u7AD9\u67E5\u770B">\u2026</a>`:"",d=a.author?`<strong class="community-comment-author">${r(a.author)}\uFF1A</strong>`:"",g=a.title?`${a.sourceLabel}\uFF5C${a.title}`:a.sourceLabel;return`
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
    `}function X(e){const t=Number(e);return!Number.isFinite(t)||t<0?"\u2014":t>=1024?`${(t/1024).toFixed(2)} GB`:`${t.toFixed(1)} MB`}function wt(){return document.getElementById("standalone-storage-card")?{sourceEl:document.getElementById("storage-card-source"),figuresEl:document.getElementById("storage-card-figures"),trackEl:document.getElementById("storage-card-track"),fillEl:document.getElementById("storage-card-fill"),metaEl:document.getElementById("storage-card-meta")}:null}function je(){const e=document.getElementById("metric-articles"),t=document.getElementById("metric-modes"),n=document.getElementById("metric-tokens"),s=document.getElementById("metric-updated"),l=document.getElementById("metric-monthly-tokens"),u=document.getElementById("metric-monthly-note"),c=wt();if(!e&&!c)return;const o=i.systemStatus,h=et(Date.now(),o?.daily_reset_hour??o?.quota_reset_hour??0);if(e)if(!o)e.textContent="\u2014",t&&(t.textContent="\u2014"),n&&(n.textContent="0 tokens"),s&&(s.textContent=`\u672C\u65E5\u7528\u91CF \xB7 ${h.resetLabel}`),l&&(l.textContent="0 tokens"),u&&(u.textContent=`\u672C\u6708\u7528\u91CF \xB7 ${h.resetLabel}`);else{const a=o.latest_edition||{},m=Number.isFinite(Number(o.edition_total_count))?Number(o.edition_total_count):(i.articles||[]).filter(x=>x&&K(x)==="edition").length,d=Date.now()-864e5;let g=0,v=0;for(const x of i.articles||[]){if(!x)continue;const N=new Date(x.published_at||"").getTime();(!Number.isFinite(N)||N>=d)&&(K(x)==="edition"?g+=1:v+=1)}const $=Array.isArray(o.recent_editions)?o.recent_editions:[],A=x=>String(x?.cycle_date||x?.date||"").trim(),p=A(o.latest_edition),f=$.filter(x=>x&&A(x)===h.cycleYYMMDD),y=f.reduce((x,N)=>x+Number(N.total_tokens||0),0),S=o.daily_usage&&typeof o.daily_usage=="object"?o.daily_usage[h.cycleYYMMDD]:void 0,w=S!==void 0&&Number.isFinite(Number(S))?Math.max(Number(S),y):f.length?y:p&&p!==h.cycleYYMMDD?0:Number(o.total_usage?.total_tokens||0),T=$.filter(x=>x&&A(x).startsWith(`${h.cycleYM}/`)),L=T.reduce((x,N)=>x+Number(N.total_tokens||0),0),_=o.monthly_usage&&typeof o.monthly_usage=="object"?o.monthly_usage[h.cycleYM]:void 0,H=_!==void 0&&Number.isFinite(Number(_))?Math.max(Number(_),L):T.length?L:p&&!p.startsWith(`${h.cycleYM}/`)?0:Number(o.total_usage?.total_tokens||0);if(e.textContent=`${m} \u7BC7`,t&&(t.textContent=`${g} / ${v}`),n&&(n.textContent=`${Number(w||0).toLocaleString()} tokens`),s){const x=o.updated_at||a.generated_at;s.textContent=x?`\u672C\u65E5\u7528\u91CF\uFF08${h.resetLabel}\uFF09\xB7 ${E(x)}`:`\u672C\u65E5\u7528\u91CF\uFF08${h.resetLabel}\uFF09`}l&&(l.textContent=`${Number(H||0).toLocaleString()} tokens`),u&&(u.textContent=`\u672C\u6708\u7528\u91CF\uFF08${h.cycleYM} \xB7 ${h.resetLabel}\uFF09`)}if(c){const a=o?.storage||{},d=String(a.mode||"").trim().toLowerCase()==="local_json",g=i.githubMeta,v=Number(a.quota_mb??a.total_mb??o?.repo_quota_mb??_e),$=Number.isFinite(v)&&v>0?v:_e,A=g&&typeof g.usedMb=="number"&&Number.isFinite(g.usedMb)?g.usedMb:Number(a.used_mb??o?.repo_used_mb??NaN);if(Number.isFinite(A)&&A>=0){const L=Math.min($,A),_=Math.max(0,$-L),H=Math.min(100,Math.max(0,L/$*100));c.sourceEl.textContent=g?.fullName?`GitHub \xB7 ${g.fullName}`:d?"\u672C\u5730 JSON":"\u7CFB\u7D71\u7D00\u9304",c.figuresEl.textContent=`\u5DF2\u4F7F\u7528 ${X(L)}\uFF08${H.toFixed(1)}%\uFF09\uFF0F \u5269\u9918 ${X(_)}\uFF08\u57FA\u6E96 ${X($)}\uFF09`,c.fillEl.style.width=`${H.toFixed(1)}%`,c.trackEl.setAttribute("aria-valuenow",H.toFixed(1))}else c.sourceEl.textContent=i.githubRepo?`GitHub \xB7 ${i.githubRepo}`:d?"\u672C\u5730 JSON":"\u672C\u5730\u975C\u614B\u6A94\u6848",c.figuresEl.textContent=d?`\u672C\u5730\u6A94\u6848\u6A21\u5F0F \xB7 \u57FA\u6E96 ${X($)}`:`\u5DF2\u4F7F\u7528 \u2014 \uFF0F \u5269\u9918 \u2014\uFF08\u57FA\u6E96 ${X($)}\uFF09`,c.fillEl.style.width="0%",c.trackEl.setAttribute("aria-valuenow","0");const p=o?.updated_at||o?.latest_edition?.generated_at||g?.pushedAt||g?.updatedAt,f=p?E(p):"\u2014",y=o?.last_github_sync_at||g?.pushedAt||"",S=y?E(y):"\u5F85\u6BCF\u65E5\u540C\u6B65",w=String(a.retention_policy||o?.retention_policy||"\u6EFE\u52D5\u6B78\u6A94").trim(),T=String(o?.quota_status||"\u6B63\u5E38 \xB7 \u9054\u4E0A\u9650\u6642\u505C\u66F4\u4E26\u4FDD\u7559\u65E2\u6709\u6B78\u6A94").trim();d||!i.githubRepo&&!g&&!o?.last_github_sync_at?c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${f} \xB7 \u5132\u5B58\u6A21\u5F0F\uFF1A\u672C\u5730 JSON \xB7 \u4FDD\u7559\uFF1A${w}`:c.metaEl.textContent=`\u6700\u8FD1\u66F4\u65B0\uFF1A${f} \xB7 GitHub \u65E5\u540C\u6B65\uFF1A${S} \xB7 \u4FDD\u7559\uFF1A${w} \xB7 \u914D\u984D\uFF1A${T}`}}function Nt(e,t){const n=r(e?.label||t),s=Array.isArray(e?.points)?e.points.map(u=>String(u||"").trim()).filter(Boolean):[],l=s.length?`<ul>${s.map(u=>`<li>${D(u,"side-point-para")||r(u)}</li>`).join("")}</ul>`:'<p class="side-empty">\u5C1A\u7121\u660E\u78BA\u7ACB\u5834\u91CD\u9EDE\u3002</p>';return`<div class="side-box"><span class="side-label">${n}</span>${l}</div>`}function Oe(){return`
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
    `}function ze(e,t=""){const n=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null;let s=G(e);const l=Ae(e);if(n&&!n.isPrimarySource&&l&&q(l.url)){const w=l.url.replace(/\/+$/,"").toLowerCase();s.some(L=>String(L.url||"").replace(/\/+$/,"").toLowerCase()===w)||(s=[{publisherId:l.publisherId||"",source:l.publisher||"\u4E3B\u8981\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:l.url},...s])}const u=Se(e.perspectives),c=qe(u,"\u89C0\u9EDE\u6574\u7406"),o=s.length?`<div class="related-report-list">${s.map(w=>fe(w)).join("")}</div>`:'<p class="muted">\u6B64\u7BC7\u66AB\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',h=Q(e),a=ue(h),m=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,d=`
      <div class="story-tag-actions-row">
        ${a}
        <div class="story-inline-actions">
          ${m}
          ${t}
        </div>
      </div>
    `,g=ut(e.previous_edition),v=D(e.background,"story-paragraph"),$=Ne(e.updates,e.background),A=D(e.notice,"notice-paragraph"),p=typeof window.TonerApp?.renderExternalRelatedMediaHtml=="function"?window.TonerApp.renderExternalRelatedMediaHtml(e):"",f=new Set((Array.isArray(e.community_comments)?e.community_comments:[]).filter(w=>w&&typeof w=="object").map(w=>De(w.platform,w.excerpt))),y=Re(e.community_comments,{heading:"\u793E\u7FA4\u98A8\u5411",ariaLabel:"\u793E\u7FA4\u98A8\u5411\uFF08\u539F\u6587\u7247\u6BB5\uFF09"}),S=Re(e.followup_comments,{heading:"\u7DB2\u53CB\u71B1\u8A55",ariaLabel:"\u7DB2\u53CB\u71B1\u8A55\uFF08\u7E8C\u5831\u539F\u6587\u7247\u6BB5\uFF09",extraClass:"community-comments-panel--followup",excludeKeys:f});return`
      <div class="story-expanded-body is-hydrating-in" itemprop="articleBody">
        ${d}
        ${g}
        ${v?`<div class="story-background">${v}</div>`:""}
        ${$}
        ${c}
        ${A?`<aside class="notice-card" aria-label="\u5224\u8B80\u63D0\u9192"><span class="notice-title">\u5224\u8B80\u63D0\u9192</span>${A}</aside>`:""}
        ${y}
        ${S}
        ${p}
        <section class="sources-panel" aria-label="\u76F8\u95DC\u5831\u5C0E">
          <span class="sources-heading">\u76F8\u95DC\u5831\u5C0E\uFF08${s.length}\uFF09</span>
          ${o}
        </section>
      </div>
    `}function St(){if(!b.storyList)return;const e=typeof ne=="function"?ne():i.siteConfig?.brand||{},t=Array.isArray(e.pipeline_steps)&&e.pipeline_steps.length?e.pipeline_steps:it,n=Array.isArray(e.credits)&&e.credits.length?e.credits:rt,s=t.map((o,h)=>`<span class="pipeline-step">${r(o)}</span>${h<t.length-1?'<span class="pipeline-arrow" aria-hidden="true">\u2192</span>':""}`).join(""),l=n.map(o=>o.anchorTarget?`
          <button type="button" class="about-item-card about-item-card--btn" data-scroll-anchor="${r(o.anchorTarget)}">
            <div class="about-item-main">
              <strong class="about-item-title">${r(o.name)}</strong>
              <span class="about-item-sub">${r(o.role)}</span>
            </div>
            <span class="about-item-arrow" aria-hidden="true">\u2193</span>
          </button>
        `:`
        <a class="about-item-card" href="${r(o.url)}" target="_blank" rel="noopener noreferrer">
          <div class="about-item-main">
            <strong class="about-item-title">${r(o.name)}</strong>
            <span class="about-item-sub">${r(o.role)}</span>
          </div>
          <span class="about-item-arrow" aria-hidden="true">\u2197</span>
        </a>
      `).join(""),u=typeof Le=="function"?Le():[],c=u.length?u.map(o=>`
      <a class="about-item-card about-item-card--rss" href="${r(o.url)}" target="_blank" rel="noopener noreferrer" title="${r(`${o.name} \u2014 ${o.url}`)}">
        <div class="about-item-main">
          <div class="about-item-head">
            ${o.tag?U(o.tag,"badge"):""}
            <strong class="about-item-title">${r(o.name)}</strong>
          </div>
          <span class="about-item-url">${r(o.url)}</span>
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
    `,je()}function At(e,t){const n=new Date(e||"");if(Number.isNaN(n.getTime())){const m=i.editionDateYYMMDD||le();return{key:m,label:m,level:"day"}}const s=typeof se=="function"?se():"Asia/Taipei",l=new Intl.DateTimeFormat("en-CA",{timeZone:s,year:"numeric",month:"2-digit",day:"2-digit"}),u=Object.fromEntries(l.formatToParts(n).map(m=>[m.type,m.value])),c=Number(u.year),o=Number(u.month),h=Number(u.day),a=Je[new Date(Date.UTC(c,o-1,h)).getUTCDay()]||"";if(t==="year")return{key:`${c}`,label:`${c} \u5E74`,level:"year"};if(t==="month")return{key:`${c}-${o}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708`,level:"month"};if(t==="week"){const m=Math.ceil((h+new Date(Date.UTC(c,o-1,1)).getUTCDay())/7);return{key:`${c}-${o}-W${m}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708 \u7B2C ${m} \u9031`,level:"week"}}return{key:`${c}-${o}-${h}`,label:`${c} \u5E74 ${String(o).padStart(2,"0")} \u6708 ${String(h).padStart(2,"0")} \u65E5\uFF08${a}\uFF09`,level:"day"}}function kt(){if(!b.storyList)return;if(!i.feedsLoaded){b.storyList.innerHTML=re(5);return}const e=Ce();if(!e.length){b.storyList.innerHTML='<div class="empty-state">\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u53EF\u8F09\u5165\u7684\u591A\u6E90\u5F59\u6574\u7BC0\u9EDE\u3002</div>',b.zoomHint&&(b.zoomHint.textContent="");return}const t=e.length,n=i.timelineZoom==="year"?55:i.timelineZoom==="month"?36:i.timelineZoom==="week"?18:0;let s=n>0?e.filter(p=>p.weight>=n):e,l=!1;if(!s.length){const p=Math.max(...e.map(y=>y.weight)),f=new Set([...e].sort((y,S)=>S.weight-y.weight).slice(0,Math.min(3,t)).filter(y=>y.weight>=p*.85).map(y=>y.id));s=e.filter(y=>f.has(y.id)),l=!0}if(b.zoomHint){const p=t-s.length;n===0?b.zoomHint.textContent=`\u986F\u793A ${s.length} \u500B\u7BC0\u9EDE`:l?b.zoomHint.textContent=`\u986F\u793A\u4EE3\u8868\u6027 ${s.length} / ${t} \u500B\u7BC0\u9EDE`:b.zoomHint.textContent=p>0?`\u986F\u793A ${s.length} / ${t} \u500B\u91CD\u9EDE\u7BC0\u9EDE`:`\u986F\u793A ${s.length} \u500B\u91CD\u9EDE\u7BC0\u9EDE`}const u=s.length,c=Math.max(36,Number(i.visibleTimelineCount)||36),o=s.slice(0,c),h=u>o.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,a=e[t-1],m=typeof se=="function"?se():"Asia/Taipei",d=a?.timestamp?ee(new Intl.DateTimeFormat("en-CA",{timeZone:m,year:"2-digit",month:"2-digit",day:"2-digit"}).format(new Date(a.timestamp)).replace(/-/g,"/")):ee(i.editionDateYYMMDD||le()),g=String(i.timelineExpandedFp||"").trim(),v=new Map;if(g)for(const p of i.articles||[]){const f=String(p?.fp||"").trim();f&&!v.has(f)&&v.set(f,p)}let $="";const A=o.map(p=>{const f=At(p.timestamp,i.timelineZoom),y=f.key!==$?($=f.key,`<div class="chronicle-stamp chronicle-stamp--${f.level}" role="heading" aria-level="3">${r(f.label)}</div>`):"",S=!!(g&&g===p.id),w=[`chronicle-item--tier-${p.tier}`,p.tier==="xl"?"chronicle-item--prominent chronicle-item--spotlight":"",p.tier==="lg"?"chronicle-item--prominent":"",S?"chronicle-item--expanded":""].filter(Boolean).join(" "),T=[];p.inTopic&&T.push('<span class="chronicle-cue chronicle-cue--topic">\u8B70\u984C</span>'),p.isNewStage?T.push('<span class="chronicle-cue">\u65B0\u968E\u6BB5</span>'):p.updateCount>0&&T.push('<span class="chronicle-cue">\u7E8C\u5831</span>'),p.outletCount>=3&&T.push(`<span class="chronicle-cue">${p.outletCount}\u6E90</span>`);const L=p.inTopic&&p.topicTitle?`\u6536\u9304\u8B70\u984C\uFF1A${p.topicTitle}\uFF08\u6B0A\u91CD ${p.weight}\uFF09`:`${p.outletCount||1} \u500B\u5A92\u9AD4\u4F86\u6E90\uFF08\u6B0A\u91CD ${p.weight}\uFF09`;let _="";if(S){const M=v.get(p.id)||{fp:p.id,title:p.title,category:p.category,published_at:p.timestamp},C=i.detailCache.has(p.id)?i.detailCache.get(p.id):M,k=i.detailLoadingFp===p.id&&!i.detailCache.has(p.id),I=ge(C,p.id,{expanded:!0}),F=J(C.background||C.digest||C.summary||""),P=/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(String(C.article_file||"").trim())&&!String(C.article_file||"").includes("..")?String(C.article_file).trim():"",Y=k?`${F?`<p class="story-lead">${r(F)}</p>`:""}${Oe()}`:ze(C,I),ye=G(C).length;_=`
            <article class="chronicle-bubble-card is-hydrating-in" data-timeline-bubble-fp="${r(p.id)}" role="region" aria-label="${r(`${p.title} \u5167\u6587`)}">
              <div class="chronicle-bubble-header">
                <span class="chronicle-bubble-meta">${r(E(C.published_at||p.timestamp))} \u30FB ${ye} \u5247\u4F86\u6E90</span>
                <div class="chronicle-bubble-actions">
                  <button type="button" class="chronicle-bubble-action" data-open-edition-fp="${r(p.id)}"${P?` data-open-edition-file="${r(P)}"`:""} title="\u65BC\u95B1\u8B80\u9801\u9762\u958B\u555F">\u5B8C\u6574\u95B1\u8B80</button>
                  <button type="button" class="chronicle-bubble-close" data-close-timeline-bubble="${r(p.id)}" aria-label="\u6536\u5408\u5167\u6587">\u6536\u5408 \xD7</button>
                </div>
              </div>
              <div class="chronicle-bubble-content">${Y}</div>
              <div class="chronicle-bubble-footer">
                <button type="button" class="chronicle-bubble-close chronicle-bubble-close--footer" data-close-timeline-bubble="${r(p.id)}">\u6536\u5408\u5167\u6587 \u2191</button>
              </div>
            </article>
          `}const H=[],x=M=>{const C=String(M||"").trim();return/^(?:\.\/)?articles\/[a-zA-Z0-9_./-]+\.json$/.test(C)&&!C.includes("..")?C:""};for(const M of Array.isArray(p.nextStages)?p.nextStages:[]){const C=x(M.articleFile),k=M.publishedAt?E(M.publishedAt):"";H.push(`
            <li class="chronicle-subitem chronicle-subitem--next">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${r(M.fp)}"${C?` data-jump-timeline-file="${r(C)}"`:""} title="${r(`\u8DF3\u8F49\u81F3\u65B0\u968E\u6BB5\u6642\u9593\u9EDE\uFF1A${M.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--next">\u65B0\u968E\u6BB5</span>
                ${k?`<span class="chronicle-sub-time">${r(k)}</span>`:""}
                <span class="chronicle-sub-title">${r(M.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2197</span>
              </button>
            </li>
          `)}for(const M of Array.isArray(p.updates)?p.updates:[]){const C=M.updatedAt?E(M.updatedAt):"",k=String(M.note||"").replace(/\s+/g," ").trim(),I=k.length>48?`${k.slice(0,48)}\u2026`:k;H.push(`
            <li class="chronicle-subitem chronicle-subitem--update">
              <button type="button" class="chronicle-sub-link" data-open-from-timeline="${r(p.id)}" data-open-timeline-force="1" aria-expanded="${S?"true":"false"}" title="${r(k)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--update">\u7E8C\u5831</span>
                ${C?`<span class="chronicle-sub-time">${r(C)}</span>`:""}
                <span class="chronicle-sub-title">${r(I)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2192</span>
              </button>
            </li>
          `)}if(p.previousEdition&&p.previousEdition.fp){const M=p.previousEdition,C=x(M.articleFile),k=M.publishedAt?E(M.publishedAt):"";H.push(`
            <li class="chronicle-subitem chronicle-subitem--prev">
              <button type="button" class="chronicle-sub-link" data-jump-timeline-fp="${r(M.fp)}"${C?` data-jump-timeline-file="${r(C)}"`:""} title="${r(`\u8DF3\u8F49\u81F3\u539F\u4E8B\u4EF6\u6642\u9593\u9EDE\uFF1A${M.title}`)}">
                <span class="chronicle-sub-badge chronicle-sub-badge--prev">\u539F\u4E8B\u4EF6</span>
                ${k?`<span class="chronicle-sub-time">${r(k)}</span>`:""}
                <span class="chronicle-sub-title">${r(M.title)}</span>
                <span class="chronicle-sub-arrow" aria-hidden="true">\u2198</span>
              </button>
            </li>
          `)}const N=H.length?`<ul class="chronicle-sublist" aria-label="\u95DC\u806F\u6642\u9593\u9EDE\u8207\u7E8C\u5831">${H.join("")}</ul>`:"";return`
          ${y}
          <div class="chronicle-node-group${S?" chronicle-node-group--expanded":""}">
            <div class="chronicle-item ${w}" data-timeline-node-fp="${r(p.id)}">
              <div class="chronicle-meta-inline">
                <span class="chronicle-time">${r(E(p.timestamp))}</span>
                ${U(p.category,"chronicle-cat-pill")}
                ${T.join("")}
              </div>
              <button type="button" class="chronicle-link" data-open-from-timeline="${r(p.id)}" aria-expanded="${S?"true":"false"}" title="${r(L)}">${r(p.title)}</button>
            </div>
            ${_}
            ${N}
          </div>
        `}).join("");b.storyList.innerHTML=`
      <div class="chronicle-axis" aria-label="\u7531\u4E0B\u800C\u4E0A\u5927\u4E8B\u8A18\u6642\u9593\u8EF8">
        <div class="chronicle-cap chronicle-cap--top">\u25B2 \u6700\u65B0\u7BC0\u9EDE</div>
        ${A}
        ${h?'<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>':""}
        <div class="chronicle-cap chronicle-cap--bottom">\u25BC \u8A18\u9304\u8D77\u9EDE\u30FB${r(d)}</div>
      </div>
    `,pe()}function xt(e,t=[]){const n=[],s=new Map,l=h=>{for(const a of h){if(!a||!a.url)continue;const m=typeof $e=="function"?$e(a.url):String(a.url).replace(/\/+$/,"").toLowerCase();if(!m)continue;const d=s.get(m);if(d){(!d.title||d.title===d.url)&&a.title&&a.title!==a.url&&(d.title=a.title),(!d.publisherId&&a.publisherId||d.source==="\u65B0\u805E\u4F86\u6E90"&&a.source!=="\u65B0\u805E\u4F86\u6E90")&&(d.publisherId=a.publisherId||d.publisherId,d.source=a.source||d.source),!d.publishedAt&&a.publishedAt&&(d.publishedAt=a.publishedAt),!d.image&&a.image&&(d.image=a.image);continue}const g={...a};s.set(m,g),n.push(g)}};if(l(G(e)),Array.isArray(t))for(const h of t)h&&typeof h=="object"&&l(G(h));if(n.length)return n;const u=Array.isArray(e.recent_titles)?e.recent_titles.map(h=>String(h||"").trim()).filter(Boolean):[],c=Array.isArray(e.sources)?e.sources.map(h=>String(h||"").trim()).filter(Boolean):[],o=Array.isArray(e.publisher_ids)?e.publisher_ids.map(h=>String(h||"").trim()).filter(Boolean):[];return u.map((h,a)=>{const m=o[a]||c[a]||c[0]||"",d=typeof ie=="function"?ie(m,"",h):{id:"",displayName:m||"\u5A92\u9AD4\u4F86\u6E90"};return{publisherId:d.id||o[a]||"",source:d.displayName||m||"\u5A92\u9AD4\u4F86\u6E90",title:h,url:"",publishedAt:""}})}function qe(e,t="\u5404\u65B9\u7ACB\u5834\u8207\u89C0\u9EDE"){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-perspectives-block">
        <h4 class="detail-subheading">${r(t)}</h4>
        <div class="topic-perspectives-list">
          ${e.map(n=>{const s=String(n?.actor||"").trim(),l=Array.isArray(n?.points)?n.points.map(h=>String(h||"").trim()).filter(Boolean):[],u=s&&typeof Z=="function"?Z(s):"tone-0",c=s?`<div class="topic-perspective-actor"><span class="soft-pill ${u}">${r(s)}</span></div>`:"",o=l.length?l.map(h=>`<p class="topic-para">${r(h)}</p>`).join(""):"";return!c&&!o?"":`
                <div class="topic-perspective-row">
                  ${c}
                  ${o?`<div class="topic-perspective-content">${o}</div>`:""}
                </div>
              `}).join("")}
        </div>
      </div>
    `}function Ct(e){const t=D(e,"topic-para");return t?t.replace(/[\[【]([^\[\]【】\n]{1,48})[\]】]/g,'<strong class="reflection-subheading">$1</strong>'):""}function Tt(e){return!Array.isArray(e)||!e.length?"":`
      <div class="topic-reflection-block">
        <h4 class="detail-subheading">\u5EF6\u4F38\u601D\u8003\u8207\u89C0\u5BDF</h4>
        <div class="topic-reflection-list">
          ${e.map(t=>{const n=Ct(t);return n?`<div class="topic-reflection-item">${n}</div>`:""}).filter(Boolean).join("")}
        </div>
      </div>
    `}function Mt(){if(!b.storyList)return;if(!i.feedsLoaded&&!(i.topics||[]).length){b.storyList.innerHTML=re(4);return}const e=xe();if(!e.length){const o=!me();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u5C1A\u7121\u8B70\u984C\u8FFD\u8E64\u7D00\u9304\u3002</p>
          ${o?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}let t=Math.max(16,Number(i.visibleTopicCount)||16);if(i.expandedTopicId){const o=e.findIndex((h,a)=>String(h.id||`topic-${a}`)===i.expandedTopicId);o>=t&&(t=o+4,i.visibleTopicCount=t)}const n=e.slice(0,t),s=e.length>n.length,l=n.map((o,h)=>{const a=String(o.id||`topic-${h}`),m=Number(o.report_count??o.hit_count??1),d=i.expandedTopicId===a,g=E(o.updated_at||o.created_at),v=`<time class="story-time">${r(g)}</time><span class="story-gradient-tag">${m} \u5247</span>`,$=typeof window.TonerApp?.renderGradientCoverCardHtml=="function"?window.TonerApp.renderGradientCoverCardHtml(o,a,"\u8B70\u984C",v):"";return`
          <button
            type="button"
            class="poker-topic-card ${d?"is-selected":""}"
            data-toggle-topic="${r(a)}"
            aria-expanded="${d?"true":"false"}"
          >
            ${$}
          </button>
        `}).join(""),u=e.find((o,h)=>String(o.id||`topic-${h}`)===i.expandedTopicId);let c="";if(u){const o=Q(u),h=u.issue_title||u.title||"\u672A\u547D\u540D\u8B70\u984C",a=u.summary||u.context||u.latest_observation||"",m=Number(u.report_count??u.hit_count??1),d=st(u),g=d?.fp&&(i.detailCache.get(d.fp)||(i.articles||[]).find(k=>String(k?.fp||"")===d.fp))||null,v=[String(u.edition_fp||u.article_fp||"").trim(),...Array.isArray(u.source_fps)?u.source_fps.map(k=>String(k||"").trim()):[]].filter(Boolean),$=[],A=new Set,p=k=>{if(!k||typeof k!="object")return;const I=String(k.fp||"").trim();I&&A.has(I)||(I&&A.add(I),$.push(k))};p(g);for(const k of v){const I=i.detailCache.get(k)||(i.articles||[]).find(F=>typeof we=="function"?we(F,k):String(F?.fp||"").trim()===k)||null;p(I)}const f=xt(u,$),y=u.perspectives??u.stances??u.viewpoints??null,S=tt(y),w=g?.perspectives?Se(g.perspectives):[],T=[],L=new Map;for(const k of[...S,...w]){const I=String(k?.actor||"").trim(),F=Array.isArray(k?.points)?k.points.map(P=>String(P||"").trim()).filter(Boolean):[];if(!(!I&&!F.length))if(I&&L.has(I)){const P=L.get(I);for(const Y of F)P.points.includes(Y)||P.points.push(Y)}else{const P={actor:I,points:[...new Set(F)]};T.push(P),I&&L.set(I,P)}}const _=String(g?.background||"").trim(),H=_?D(_,"story-paragraph"):"",x=g?.updates?Ne(g.updates,_):"",N=Array.isArray(u.reflection)?u.reflection:[],M=f.length?`<div class="related-report-list">${f.map(k=>fe(k)).join("")}</div>`:'<p class="muted">\u5C1A\u7121\u76F8\u95DC\u5831\u5C0E\u3002</p>',C=oe(u.updated_at||u.created_at);c=`
        <article id="topic-dossier-panel" class="story-card topic-dossier-card is-expanded is-hydrating-in" data-topic-panel="${r(i.expandedTopicId)}" itemscope itemtype="https://schema.org/NewsArticle">
          <div class="story-meta topic-dossier-meta">
            <span class="topic-dossier-tag">\u8B70\u984C\u6A94\u6848</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <span>\u6574\u5408 ${m} \u5247\u5831\u5C0E</span>
            <span class="meta-sep" aria-hidden="true">\xB7</span>
            <time class="story-time"${C?` datetime="${r(C)}"`:""} itemprop="datePublished">${r(E(u.updated_at||u.created_at))}</time>
          </div>
          <h1 class="story-title topic-dossier-title" itemprop="headline">${r(h)}</h1>
          ${ue(o)}
          ${a?`<div class="story-background" itemprop="articleBody">${D(a,"story-paragraph")}</div>`:""}
          ${pt(d)}
          <div class="story-expanded-body topic-expanded-body">
            ${H?`<section class="topic-linked-edition-body"><h3 class="detail-subheading">\u4E8B\u4EF6\u8108\u7D61\uFF08\u4F86\u81EA\u6B63\u520A\u5831\u5C0E\uFF09</h3><div class="story-background">${H}</div>${x}</section>`:""}
            ${qe(T,"\u5404\u65B9\u7ACB\u5834\u8207\u8B70\u8AD6")}
            ${Tt(N)}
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
    `,n}function Lt(e,t=[]){const n=[...Array.isArray(t)?t:[],...nt(e)];if(!n.length)return"";const s=new Set,l=[];for(const c of n){const o=String(c.url||"").replace(/\/+$/,"").toLowerCase();o&&!s.has(o)&&(s.add(o),l.push(c))}return`<div class="related-report-list related-report-list--digest" aria-label="\u76F8\u95DC\u5831\u5C0E">${l.slice(0,4).map(c=>fe({publisherId:c.publisherId||c.publisher_id||"",source:c.source||"\u76F8\u95DC\u5A92\u9AD4",title:c.title,url:c.url})).join("")}</div>`}function re(e=6){return`<div aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5831\u5C0E\u6E05\u55AE" class="story-list">${Array.from({length:e},(n,s)=>`
        <div class="list-two-line is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <span class="skeleton-line skeleton-line--md ${s%2===0?"skeleton-w-90":"skeleton-w-80"}"></span>
        </div>
      `).join("")}</div>`}function Et(e,t){const n=ve(e),s=e.title||"\u672A\u547D\u540D\u9078\u8B80",l=E(e.published_at);return`
      <div class="list-two-line list-two-line--digest digest-row" data-fp="${r(t)}">
        <button type="button" class="digest-row-trigger" data-list-open="${r(t)}">
          ${U(n,"digest-cat-pill")}
          <span class="digest-row-title">${r(s)}</span>
          ${l?`<time class="digest-row-time story-time">${r(l)}</time>`:""}
        </button>
      </div>
    `}function ge(e,t,{expanded:n=!1}={}){const s=typeof te=="function"?te(e?.article_file||""):"";return`
      <button
        type="button"
        class="${n?"action-btn edition-share-btn edition-share-btn--expanded":"edition-share-btn"}"
        data-share-fp="${r(t)}"
        ${s?`data-share-file="${r(s)}"`:""}
        aria-label="\u5206\u4EAB\u300C${r(e?.title||"\u6B64\u7BC7\u65B0\u805E")}\u300D\u7684\u5B9A\u4F4D\u9023\u7D50"
        title="\u8907\u88FD\u5206\u4EAB\u9023\u7D50\uFF08\u53EF\u76F4\u63A5\u5B9A\u4F4D\u5230\u6B64\u7BC7\u65B0\u805E\uFF09"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>
        <span class="edition-share-label">\u5206\u4EAB</span>
      </button>
    `}function oe(e){const t=String(e||"").trim();if(!t)return"";const n=new Date(t);return Number.isNaN(n.getTime())?"":n.toISOString()}function _t(e,t){const n=ve(e),s=G(e).length,l=e.title||"\u672A\u547D\u540D\u591A\u6E90\u5F59\u6574",u=J(e.background),c=E(e.published_at),o=oe(e.published_at);return`
      <div class="list-two-line list-two-line--edition edition-preview-card" data-fp="${r(t)}">
        <button type="button" class="edition-card-trigger" data-list-open="${r(t)}">
          <div class="edition-card-meta">
            ${U(n,"edition-cat-pill")}
            ${s>0?`<span class="story-source-count">${s} \u5247\u4F86\u6E90</span>`:""}
            ${c?`<time class="edition-card-time story-time"${o?` datetime="${r(o)}"`:""}>${r(c)}</time>`:""}
          </div>
          <span class="edition-card-title">${r(l)}</span>
          ${u?`<span class="edition-card-lead">${r(u)}</span>`:""}
        </button>
        <div class="edition-card-foot">
          ${ge(e,t,{expanded:!1})}
          <button type="button" class="edition-card-cta-btn" data-list-open="${r(t)}">
            <span>\u95B1\u8B80\u5B8C\u6574\u6574\u7406</span>
            <span aria-hidden="true">\u203A</span>
          </button>
        </div>
      </div>
    `}function he(e){if(!e)return;const t=e.closest("[data-external-media-card]");if(e.hidden=!0,t){t.classList.add("is-fallback-card");const n=t.querySelector(".rss-external-fallback-card");n&&(n.hidden=!1);const s=t.querySelector(".rss-external-media-caption");s&&!s.dataset.fallbackApplied&&(s.dataset.fallbackApplied="1",s.textContent=s.textContent.replace("\u65B0\u805E\u95DC\u806F\u5716","\u5916\u9023\u5716\u7247\u66AB\u6642\u7121\u6CD5\u8F09\u5165"))}}function be(e){if(e){for(const t of e.querySelectorAll("img[data-external-media-img]"))t.addEventListener("error",()=>he(t),{once:!0}),t.addEventListener("load",()=>{(t.naturalWidth<=1||t.naturalHeight<=1)&&he(t)},{once:!0}),t.complete&&t.naturalWidth===0&&he(t);for(const t of e.querySelectorAll("img[data-cover-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const s=t.closest("[data-cover-slot-fp]")?.querySelector(".story-gradient-cover");s&&(s.hidden=!1)},{once:!0});for(const t of e.querySelectorAll("img[data-cover-bg-fp]"))t.addEventListener("error",()=>{t.hidden=!0;const n=t.closest(".story-gradient-cover");n?.classList.remove("has-bg-photo");const s=n?.querySelector(".story-gradient-badge");s&&(s.hidden=!0)},{once:!0})}}function Ue(e,t,n,s=""){return`
      <nav class="story-footer story-footer--reading${s?" has-share":""}" aria-label="\u7BC7\u76EE\u5207\u63DB\u5C0E\u89BD">
        <button type="button" class="action-btn reading-nav-prev" data-nav-story-fp="${r(t)}" ${t?"":"disabled"}>
          <span>\u2190 \u4E0A\u4E00\u7BC7</span>
        </button>
        <div class="reading-nav-center">
          <button type="button" class="action-btn action-btn--primary reading-nav-collapse" data-list-collapse="${r(e)}" title="\u6536\u5408\u4E26\u8FD4\u56DE\u5217\u8868">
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
    `}function We(e,t,n="",s=""){const l=K(e),u=window.TonerApp?.renderCoverSlotHtml,c=window.TonerApp?.renderExternalRelatedMediaHtml,o=ge(e,t,{expanded:!0});if(l==="digest"){const S=e.background||e.digest||e.summary||"",w=Ae(e),T=typeof window.TonerApp?.extractRssMediaInfo=="function"?window.TonerApp.extractRssMediaInfo(e):null,L=typeof c=="function"?c(e):"",_=D(S,"story-paragraph"),H=ue(Q(e)),x=`<button type="button" class="action-btn reader-mode-toggle-btn reader-mode-toggle-btn--sm" data-toggle-reader-mode title="\u5207\u63DB\u7D14\u6DE8\u95B1\u8B80\u6392\u7248"><span>${document.body.classList.contains("is-focus-reading-mode")?"\u9000\u51FA\u95B1\u8B80":"\u95B1\u8B80"}</span></button>`,N=`
        <div class="story-tag-actions-row">
          ${H}
          <div class="story-inline-actions">
            ${x}
            ${o}
          </div>
        </div>
      `,M=E(e.published_at),C=oe(e.published_at),k=`<time class="story-time"${C?` datetime="${r(C)}"`:""} itemprop="datePublished">${r(M)}</time>`,I=typeof u=="function"?u(e,t,"\u9078\u8B80",k,{headingTag:"h1",itemprop:"headline"}):"",F=[];T&&!T.isPrimarySource&&w&&q(w.url)&&F.push({publisherId:w.publisherId||"",source:w.publisher||"\u539F\u59CB\u4F86\u6E90",title:e.title||"\u5831\u5C0E\u539F\u6587",url:w.url});const P=Lt(e,F),Y=!L&&w&&q(w.url),ye=Q(e).length>0;return`
        <article class="story-card list-active-card list-active-card--digest is-hydrating-in" data-fp="${r(t)}" itemscope itemtype="https://schema.org/NewsArticle">
          ${I}
          <div class="story-tag-actions-row${ye?"":" is-tags-empty"}">
            ${H}
            <div class="story-inline-actions">
              ${x}
              ${o}
            </div>
          </div>
          ${_?`<div class="story-background story-digest-body" itemprop="articleBody">${_}</div>`:""}
          ${Y||L||P?`
            <div class="story-footer--digest">
              ${Y?dt(w.url,w.publisher):""}
              ${L}
              ${P}
            </div>
          `:""}
          ${Ue(t,n,s,o)}
        </article>
      `}const h=i.detailLoadingFp===t&&!i.detailCache.has(t),a=i.detailCache.has(t)?i.detailCache.get(t):e,m=!!i.editionDetailExpanded,d=G(a).length,g=J(a.background),v=E(a.published_at),$=oe(a.published_at),A=`<time class="story-time"${$?` datetime="${r($)}"`:""} itemprop="datePublished">${r(v)}</time><span class="story-source-count">${d} \u5247\u4F86\u6E90</span>`,p=typeof u=="function"?u(a,t,"",A,{headingTag:"h1",itemprop:"headline"}):"";let f="";h?f=`
        ${g?`<p class="story-lead" itemprop="articleBody">${r(g)}</p>`:""}
        ${Oe()}
      `:m?f=ze(a,o):g&&(f=`<p class="story-lead" itemprop="articleBody">${r(g)}</p>`);const y=i.highlightedFp===t;return`
      <article class="story-card list-active-card ${m&&!h?"is-expanded":""} ${y?"is-share-target":""} is-hydrating-in" data-fp="${r(t)}" itemscope itemtype="https://schema.org/NewsArticle">
        ${p}
        ${f}
        ${Ue(t,n,s,o)}
      </article>
    `}function z(e,t,n,s){let l=document.querySelector(e);!l&&s&&(l=document.createElement("meta"),l.setAttribute(t,n),document.head.appendChild(l)),l&&l.setAttribute("content",String(s||""))}function It(){const e=typeof ne=="function"?ne():i.siteConfig?.brand||{},t=String(e?.name||"Public News Excerpt Reader").trim(),n=String(e?.description||"").trim();let s="",l="",u=!1;if(i.view==="live"&&i.activeItemFp){const a=i.activeItemFp,m=i.detailCache.get(a)||(i.articles||[]).find((d,g)=>String(d?.fp||`item-${g}`)===a)||null;m&&m.title&&(s=String(m.title).trim(),l=J(m.background||m.digest||m.summary||"")||n,u=!0)}else if(i.view==="topics"&&i.expandedTopicId){const a=(i.topics||[]).find((m,d)=>String(m?.id||`topic-${d}`)===i.expandedTopicId);a&&(s=String(a.issue_title||a.title||"").trim(),l=J(a.summary||a.context||a.latest_observation||"")||n,u=!!s)}const c=b.introDashboard||document.getElementById("intro-dashboard"),o=b.introWeatherBlock||document.getElementById("intro-weather-block"),h=b.introEmergencyBlock||document.getElementById("intro-emergency-block");o&&o.setAttribute("role","complementary"),h&&h.setAttribute("role","complementary"),u&&s?(document.title=`${s}\uFF5C${t}`,document.documentElement.setAttribute("data-reader-article","true"),c&&c.setAttribute("role","complementary"),z('meta[property="og:type"]',"property","og:type","article"),z('meta[property="og:title"]',"property","og:title",s),l&&(z('meta[property="og:description"]',"property","og:description",l),z('meta[name="description"]',"name","description",l))):(document.title=t,document.documentElement.removeAttribute("data-reader-article"),c&&c.removeAttribute("role"),z('meta[property="og:type"]',"property","og:type","website"),z('meta[property="og:title"]',"property","og:title",t),n&&(z('meta[property="og:description"]',"property","og:description",n),z('meta[name="description"]',"name","description",n)))}function W(){if(!b.storyList)return;if(ot(),It(),b.editionHeading&&(b.editionHeading.textContent=Ve[i.view]||"\u65B0\u805E"),b.editionDate&&(b.editionDate.textContent=i.editionDateYYMMDD?ee(i.editionDateYYMMDD):ee(le())),i.view==="about")return St();if(i.view==="timeline")return kt();if(i.view==="topics"){const d=Mt()||[];be(b.storyList),pe();const g=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(typeof g=="function"&&d.length){const v=new Map;d.forEach((p,f)=>{v.set(String(p.id||`topic-${f}`),p)});const $=p=>{const f=p?.getAttribute("data-toggle-topic")||"",y=v.get(f);!y||p.dataset.coverRequested==="1"||(p.dataset.coverRequested="1",g(y,f).then(S=>{if(!S||Array.isArray(S)&&!S.length||i.view!=="topics")return;const w=p.querySelector(".story-gradient-cover");w&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(w,S,"",{isHero:!1})}))},A=[...b.storyList.querySelectorAll(".poker-topic-card[data-toggle-topic]")];if(typeof IntersectionObserver=="function"){j=new IntersectionObserver((p,f)=>{for(const y of p)y.isIntersecting&&(f.unobserve(y.target),$(y.target))},{rootMargin:"260px 0px",threshold:0});for(const p of A)j.observe(p)}else A.slice(0,8).forEach($)}return}if(!i.feedsLoaded&&!(i.articles||[]).length){b.storyList.innerHTML=re(6);return}const e=ke();if(!e.length){const d=!me();b.storyList.innerHTML=`
        <div class="empty-state">
          <p>\u76EE\u524D\u7BE9\u9078\u689D\u4EF6\u4E0B\u6C92\u6709\u7B26\u5408\u7684\u5831\u5C0E\u3002</p>
          ${d?'<div class="empty-state-action"><button type="button" class="action-btn" data-cat-reset="true">\u986F\u793A\u5168\u90E8\u5206\u985E</button></div>':""}
        </div>
      `;return}const t=i.activeItemFp;let n=Math.max(18,Number(i.visibleStoryCount)||18);if(t){const d=e.findIndex((g,v)=>String(g.fp||`item-${v}`)===t);d>=n&&(n=d+6,i.visibleStoryCount=n)}const s=e.slice(0,n),l=e.length>s.length||Array.isArray(i.archivePendingPaths)&&i.archivePendingPaths.length>0,u=document.body.classList.contains("is-focus-reading-mode"),c=[];let o=[];const h=()=>{o.length&&(c.push(`<div class="digest-group" role="list" aria-label="\u65B0\u805E\u9078\u8B80\u6E05\u55AE">${o.join("")}</div>`),o=[])},a=new Map;if(u&&t){const d=e.findIndex((g,v)=>String(g.fp||`item-${v}`)===t);if(d>=0){const g=e[d];a.set(t,g);const v=d>0?e[d-1]:null,$=d<e.length-1?e[d+1]:null,A=v?String(v.fp||`item-${d-1}`):"",p=$?String($.fp||`item-${d+1}`):"";c.push(We(g,t,A,p))}else c.push(re(1))}else s.forEach((d,g)=>{const v=String(d.fp||`item-${g}`);if(a.set(v,d),i.activeItemFp===v){h();const $=g>0?e[g-1]:null,A=g<e.length-1?e[g+1]:null,p=$?String($.fp||`item-${g-1}`):"",f=A?String(A.fp||`item-${g+1}`):"";c.push(We(d,v,p,f));return}K(d)==="edition"?(h(),c.push(_t(d,v))):o.push(Et(d,v))}),h(),l&&c.push('<div id="story-scroll-sentinel" class="story-scroll-sentinel" aria-hidden="true"></div>');b.storyList.innerHTML=c.join(""),be(b.storyList),pe();const m=[...b.storyList.querySelectorAll(".edition-preview-card[data-fp], .digest-row[data-fp]")];if(typeof IntersectionObserver=="function"&&m.length){j=new IntersectionObserver((g,v)=>{for(const $ of g){if(!$.isIntersecting)continue;v.unobserve($.target);const A=$.target.getAttribute("data-fp")||"",p=a.get(A);p&&(K(p)==="edition"?Ie(p,A):He(p,A))}},{rootMargin:"160px 0px",threshold:0});let d=0;for(const g of m){const v=g.getAttribute("data-fp")||"";v&&(g.classList.contains("edition-preview-card")?ce.has(v)||j.observe(g):d<16&&!de.has(v)&&(d+=1,j.observe(g)))}}if(t){const d=e.findIndex((f,y)=>String(f.fp||`item-${y}`)===t),g=d>=0?e[d]:null,v=g&&i.detailCache.has(t)?i.detailCache.get(t):g,$=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;v&&typeof $=="function"&&$(v,t).then(f=>{if(!f||Array.isArray(f)&&!f.length||i.activeItemFp!==t)return;const S=b.storyList?.querySelector(`[data-cover-slot-fp="${CSS.escape(t)}"]`)?.querySelector(".story-gradient-cover");S&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover(S,f,"",{isHero:!0})});const A=d>0?e[d-1]:null,p=d>=0&&d<e.length-1?e[d+1]:null;for(const[f,y]of[[p,d+1],[A,d-1]]){if(!f)continue;const S=String(f.fp||`item-${y}`);K(f)==="edition"?Ie(f,S):He(f,S)}}}function Ht(e){switch(e){case"sun":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';case"partly":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M2 12h2M17.5 19H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 19Z"/><path d="M12 6a4 4 0 0 1 3.7 2.5"/></svg>';case"fog":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10h16M3 14h18M5 18h14"/><path d="M7 10a5 5 0 0 1 10 0"/></svg>';case"rain":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>';case"storm":return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 15H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 15Z"/><path d="M13 15l-2 4h3l-2 3"/></svg>';default:return'<svg class="intro-weather-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.4-7.98 5 5 0 0 1 9.6-1.4A3.5 3.5 0 0 1 17.5 18Z"/></svg>'}}function ae(e){e&&(e.removeAttribute("role"),e.removeAttribute("tabindex"),e.removeAttribute("aria-expanded"),e.removeAttribute("aria-label"))}function Ye(){const e=b.introEmergencyBlock,t=b.introEmergencyList,n=b.introEmergencyMeta,s=b.introEmergencyToggle,l=b.introEmergencyControls,u=b.introEmergencyCats,c=b.introEmergencyExpiredToggle;if(!e||!t)return;const o=(typeof V=="function"?V():i.siteConfig)?.frontend?.alerts||{};if(o.enabled===!1){e.hidden=!0;return}e.hidden=!1;const h=String(o.source_name||"").trim();if(!i.introEmergencyLoaded){e.classList.add("is-collapsed"),e.classList.remove("is-clickable"),ae(e),n&&(n.textContent="\u8F09\u5165\u5373\u6642\u793A\u8B66\u4E2D"),s&&(s.hidden=!0),l&&(l.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-ticker-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u6025\u96E3\u5FEB\u5831">
          <span class="skeleton-box skeleton-tag"></span>
          <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
        </div>
      `;return}const a=i.introEmergencyError;if(a){e.classList.remove("is-collapsed","is-clickable"),ae(e);const f=a.timestamp?E(a.timestamp):"";n&&(n.textContent=f?`\u4F86\u6E90\u8B80\u53D6\u7570\u5E38 \xB7 ${f}`:"\u4F86\u6E90\u8B80\u53D6\u7570\u5E38"),s&&(s.hidden=!0),l&&(l.hidden=!0),t.innerHTML=`
        <div class="intro-emergency-error-log" role="alert">
          <div class="intro-emergency-error-title">\u7121\u6CD5\u53D6\u5F97\u6025\u96E3\u5FEB\u5831\u4F86\u6E90\u8CC7\u6599</div>
          <p class="intro-emergency-error-msg">${r(a.message||`${h||"\u793A\u8B66"} ${a.mode==="rss"?"RSS":"CSV"} \u8B80\u53D6\u5931\u6557\u3002`)}</p>
          <pre class="intro-emergency-error-detail">${r(`[ERROR LOG] ${a.timestamp||""}
URL: ${a.url||""}
Detail: ${a.detail||"Unknown error"}`)}</pre>
        </div>
      `;return}const m=Array.isArray(i.introEmergencyAllAlerts)?i.introEmergencyAllAlerts:[],d=Array.isArray(i.introEmergencyAlerts)?i.introEmergencyAlerts:[],g=m.filter(f=>f.isExpired).length;if(!i.introEmergencyExpanded){const f=m.length>0;if(e.classList.add("is-collapsed"),e.classList.toggle("is-clickable",f),f?(e.setAttribute("role","button"),e.setAttribute("tabindex","0"),e.setAttribute("aria-expanded","false"),e.setAttribute("aria-label","\u6025\u96E3\u5FEB\u5831\uFF0C\u9EDE\u64CA\u5C55\u958B\u5B8C\u6574\u793A\u8B66\u6E05\u55AE")):ae(e),s&&(s.hidden=!0,s.setAttribute("aria-expanded","false")),l&&(l.hidden=!0),!d.length){n&&(n.textContent=g>0?`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66 \xB7 \u542B ${g} \u5247\u903E\u671F\uFF08\u9EDE\u64CA\u67E5\u770B\uFF09`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66"),t.innerHTML='<div class="intro-emergency-empty">\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66</div>';return}const y=d.length,w=((Number(i.introEmergencyTickerIdx)||0)%y+y)%y;i.introEmergencyTickerIdx=w;const T=d[w],L=T.summary||T.title||"";n&&(n.textContent=y>1?`\u751F\u6548\u4E2D ${y} \u5247 \xB7 ${w+1}/${y} \xB7 \u9EDE\u64CA\u5C55\u958B`:"\u751F\u6548\u4E2D 1 \u5247 \xB7 \u9EDE\u64CA\u5C55\u958B"),t.innerHTML=`
        <div class="intro-emergency-ticker">
          <div class="intro-emergency-ticker-row ${y>1?"is-flipping":""}" data-ticker-index="${w}">
            <span class="intro-emergency-cat intro-emergency-ticker-cat">${r(T.category)}</span>
            <p class="intro-emergency-ticker-summary">${r(L)}</p>
          </div>
        </div>
      `;return}e.classList.remove("is-collapsed","is-clickable"),ae(e);const v=i.introEmergencyShowExpired?m:d,$=[];for(const f of v){const y=String(f?.category||"").trim();y&&!$.includes(y)&&$.push(y)}i.introEmergencyCategory!=="all"&&!$.includes(i.introEmergencyCategory)&&(i.introEmergencyCategory="all");const A=typeof Te=="function"?Te():d,p=i.introEmergencyUpdatedAt?E(i.introEmergencyUpdatedAt):"";if(n){const f=h?`${h} `:"",y=d.length?`${f}\u751F\u6548\u4E2D ${d.length} \u5247`:"\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";n.textContent=p?`${y} \xB7 \u66F4\u65B0 ${p}`:y}if(l){const f=m.length>0;if(l.hidden=!f,f){if(u){const y=[{value:"all",label:`\u5168\u90E8\uFF08${v.length}\uFF09`},...$.map(S=>({value:S,label:`${S}\uFF08${v.filter(w=>w.category===S).length}\uFF09`}))];u.innerHTML=y.map(S=>`<button type="button" class="intro-emergency-cat-btn" data-emergency-cat="${r(S.value)}" aria-pressed="${i.introEmergencyCategory===S.value?"true":"false"}">${r(S.label)}</button>`).join("")}c&&(c.hidden=g===0,c.setAttribute("aria-pressed",i.introEmergencyShowExpired?"true":"false"),c.textContent=i.introEmergencyShowExpired?"\u50C5\u770B\u6709\u6548\u793A\u8B66":`\u986F\u793A\u5DF2\u904E\u671F\uFF08${g}\uFF09`)}}if(s&&(s.hidden=!1,s.setAttribute("aria-expanded","true"),s.textContent="\u6536\u5408\u5FEB\u5831"),!A.length){const f=i.introEmergencyCategory!=="all"||!!String(i.introEmergencyKeyword||"").trim();let y="\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66";f&&v.length>0?y="\u6C92\u6709\u7B26\u5408\u76EE\u524D\u985E\u5225\u6216\u95DC\u9375\u5B57\u689D\u4EF6\u7684\u793A\u8B66":!i.introEmergencyShowExpired&&g>0&&(y=`\u76EE\u524D\u7121\u6709\u6548\u793A\u8B66\uFF08\u5171 ${g} \u7B46\u8CC7\u6599\u7686\u5DF2\u903E\u671F\uFF09`),t.innerHTML=`<div class="intro-emergency-empty">${r(y)}</div>`;return}t.innerHTML=A.map(f=>{const y=f.updatedAt?`\u66F4\u65B0 ${E(f.updatedAt)}`:"",S=[f.author||f.source,y].filter(Boolean),w=f.effectiveStr||f.effective||"",T=f.expiresStr||f.expires||"",L=w&&T?`${w} \uFF5E ${T}`:w?`${w} \u8D77`:T?`\u81F3 ${T}`:"",_=f.cap_url||f.url||"",x=/\.cap(?:\?|$)|ncdr\.nat\.gov\.tw|\/cap\//i.test(_)?"\u67E5\u770B\u539F\u59CB CAP \u793A\u8B66 \u2197":"\u67E5\u770B\u539F\u59CB\u793A\u8B66 \u2197",N=_&&q(_)?`<a class="intro-emergency-link" href="${r(_)}" target="_blank" rel="noopener noreferrer">${x}</a>`:"";return`
          <div class="intro-emergency-item ${f.isExpired?"is-expired":""}">
            <div class="intro-emergency-meta-row">
              <span class="intro-emergency-cat">${r(f.category)}</span>
              ${f.isExpired?'<span class="intro-emergency-expired-tag">\u5DF2\u904E\u671F</span>':""}
              <span>${r(S.join(" \xB7 "))}</span>
            </div>
            <h3 class="intro-emergency-title">${r(f.title)}</h3>
            ${L?`<p class="intro-emergency-window">\u6709\u6548\u6642\u6BB5\uFF1A${r(L)}</p>`:""}
            ${f.summary?`<p class="intro-emergency-summary">${r(f.summary)}</p>`:""}
            ${N}
          </div>
        `}).join("")}function Ze(){const e=b.introWeatherBlock||document.getElementById("intro-weather-block"),t=b.introWeatherGrid,n=b.introWeatherMeta,s=b.introWeatherNote;if(!t)return;const l=(typeof V=="function"?V():i.siteConfig)?.frontend?.weather||{},u=Array.isArray(l.locations)&&l.locations.length>0;if(l.enabled===!1||!u){e&&(e.hidden=!0);return}e&&(e.hidden=!1);const c=String(l.region_label||(typeof V=="function"?V():i.siteConfig)?.region?.name||"").trim()||"\u5340\u57DF",o=String(l.source_label||"Open-Meteo").trim()||"Open-Meteo",h=String(l.empty_message||`\u66AB\u6642\u7121\u6CD5\u53D6\u5F97${c}\u4E03\u65E5\u6C23\u8C61\u8CC7\u6599\u3002`).trim(),a=i.introWeather;if(!a||!Array.isArray(a.days)||!a.days.length){if(n&&(n.textContent=`${o} \xB7 ${c}`),s&&(s.hidden=!0,s.textContent=""),!i.introWeatherLoaded){t.innerHTML=Array.from({length:7},(m,d)=>`
          <div class="intro-weather-day is-skeleton ${d===0?"is-today":""}" aria-hidden="true">
            <span class="skeleton-line skeleton-line--xs skeleton-w-50"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-box intro-weather-skeleton-icon"></span>
            <span class="skeleton-line skeleton-line--xs skeleton-w-65"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-80"></span>
          </div>
        `).join("");return}t.innerHTML=`<div class="intro-weather-empty">${r(h)}</div>`;return}n&&(n.textContent=`${a.regionLabel||c} \xB7 ${a.source||o}`),s&&(a.summaryNote?(s.hidden=!1,s.textContent=a.summaryNote):(s.hidden=!0,s.textContent="")),t.innerHTML=a.days.slice(0,7).map(m=>{const d=Number.isFinite(Number(m.tempLow))&&Number.isFinite(Number(m.tempHigh))?`${m.tempLow}\xB0\u2013${m.tempHigh}\xB0`:"\u2014",g=Number.isFinite(Number(m.popMax))?`\u964D\u96E8 ${m.popMax}%`:"";return`
          <div class="intro-weather-day ${m.isToday?"is-today":""}">
            <span class="intro-weather-wd">${r(m.weekday||"")}</span>
            <span class="intro-weather-date">${r(m.dateLabel||m.date||"")}</span>
            ${Ht(m.icon)}
            <span class="intro-weather-cond">${r(m.condition||"")}</span>
            <span class="intro-weather-temp">${r(d)}</span>
            ${g?`<span class="intro-weather-pop">${r(g)}</span>`:""}
          </div>
        `}).join("")}function Ke(){const e=b.introSummaryBody,t=b.introSummaryMeta,n=b.introSummaryToggle,s=b.introSummaryFoot||document.getElementById("intro-summary-foot");if(!e)return;const l=i.introSummary;if(!l){if(t&&(t.textContent=i.introSummaryLoaded?"":"\u8F09\u5165\u5F59\u6574\u63D0\u8981\u4E2D"),n&&(n.hidden=!0),s&&(s.hidden=!0),!i.introSummaryLoaded){e.innerHTML=`
          <div class="intro-summary-skeleton" aria-busy="true" aria-label="\u6B63\u5728\u8F09\u5165\u5373\u6642\u7126\u9EDE\u65B0\u805E">
            <span class="skeleton-line skeleton-line--md skeleton-w-100"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-80"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--sm skeleton-w-65"></span>
          </div>
        `;return}e.innerHTML='<p class="intro-summary-lead">\u76EE\u524D\u66AB\u7121\u5373\u6642\u7126\u9EDE\u65B0\u805E\u7D00\u9304\u3002</p>';return}if(t){const m=l.updated_at?` \xB7 ${E(l.updated_at)}`:"";t.textContent=`${l.window_label||"\u904E\u53BB 24 \u5C0F\u6642"}${m}`}const u=Array.isArray(l.highlights)?l.highlights:[],c=Array.isArray(l.full_sections)?l.full_sections:[],o=c.length>0;s&&(s.hidden=!o),n&&(n.hidden=!o,n.setAttribute("aria-expanded",i.introSummaryExpanded?"true":"false"),n.textContent=i.introSummaryExpanded?"\u6536\u5408\u5B8C\u6574\u5F59\u6574":"\u5C55\u958B\u5B8C\u6574\u5F59\u6574");const h=u.length?`<ul class="intro-summary-highlights">${u.slice(0,3).map(m=>`
          <li class="intro-summary-highlight-item">
            ${U(m.category||"\u91CD\u9EDE","intro-summary-cat")}
            <span>${r(m.text||m.summary||"")}</span>
          </li>`).join("")}</ul>`:"",a=o?`<div class="intro-summary-full" ${i.introSummaryExpanded?"":"hidden"}>
          ${c.map(m=>`
            <div class="intro-summary-sec">
              <div class="intro-summary-sec-head">
                ${U(m.category||"\u7D9C\u5408","intro-summary-cat")}
                <h3 class="intro-summary-sec-title">${r(m.headline||"")}</h3>
              </div>
              <p class="intro-summary-sec-desc">${r(m.summary||"")}</p>
            </div>`).join("")}
        </div>`:"";e.innerHTML=`
      <p class="intro-summary-lead">${r(l.lead_summary||"")}</p>
      ${h}
      ${a}
    `}function Ge(){const e=b.introFocusList,t=b.introFocusMeta;if(!e)return;if(!i.introFocusLocked){if(t&&(t.textContent="\u591A\u6E90\u5F59\u6574\u7CBE\u9078"),e.dataset.focusRenderKey==="skeleton")return;e.dataset.focusRenderKey="skeleton",e.innerHTML=Array.from({length:4},()=>`
        <div class="intro-focus-card is-skeleton" aria-hidden="true">
          <span class="skeleton-line skeleton-line--xs skeleton-w-35"></span>
          <div class="intro-focus-skeleton-lines">
            <span class="skeleton-line skeleton-line--md skeleton-w-90"></span>
            <span class="skeleton-line skeleton-line--md skeleton-w-65"></span>
          </div>
        </div>
      `).join("");return}const n=typeof Me=="function"?Me(4):[],s=n.length?`items:${n.map(c=>`${c.fp}|${c.title}|${c.category}|${c.outletCount}`).join("||")}`:"empty";if(t&&(t.textContent=n.length?`\u9AD8\u6B0A\u91CD\u591A\u6E90\u5F59\u6574\u7CBE\u9078 ${n.length} \u5247`:"\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u7CBE\u9078"),e.dataset.focusRenderKey===s)return;if(e.dataset.focusRenderKey=s,!n.length){O&&(O.disconnect(),O=null),e.innerHTML='<div class="intro-focus-empty">\u8FD1 72 \u5C0F\u6642\u5167\u5C1A\u7121\u53EF\u5448\u73FE\u7684\u591A\u6E90\u5F59\u6574\u7126\u9EDE\u3002</div>';return}const l=window.TonerApp?.renderGradientCoverCardHtml,u=window.TonerApp?.resolveCoverPhotoCandidates||window.TonerApp?.resolveCoverPhotoUrl;if(e.innerHTML=n.map(c=>{const o=c.sourceItem||c,h=c.publishedAt?E(c.publishedAt):"",a=[];h&&a.push(`<time class="story-time">${r(h)}</time>`),c.outletCount>0&&a.push(`<span class="story-gradient-tag">${c.outletCount} \u5247</span>`);const m=a.join(""),d=typeof l=="function"?l(o,c.fp,c.category||"\u7126\u9EDE",m):`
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
        `}).join(""),be(e),O&&(O.disconnect(),O=null),typeof u=="function"){const c=new Map;n.forEach(a=>{const m=String(a.fp||"").trim();m&&c.set(m,a)});const o=a=>{const m=a?.getAttribute("data-intro-focus-fp")||"",d=c.get(m);if(!d||a.dataset.coverRequested==="1")return;a.dataset.coverRequested="1";const g=d.sourceItem||d;u(g,m).then(v=>{if(!v||Array.isArray(v)&&!v.length)return;const $=a.querySelector(".story-gradient-cover");$&&typeof window.TonerApp?.applyPhotoToCover=="function"&&window.TonerApp.applyPhotoToCover($,v,"",{isHero:!1})})},h=[...e.querySelectorAll(".intro-focus-card[data-intro-focus-fp]")];if(typeof IntersectionObserver=="function"&&h.length){O=new IntersectionObserver((a,m)=>{for(const d of a)d.isIntersecting&&(m.unobserve(d.target),o(d.target))},{rootMargin:"280px 0px",threshold:0});for(const a of h)O.observe(a)}else h.forEach(o)}}function Bt(){Ye(),Ze(),Ke(),Ge(),typeof window.TonerApp?.syncNavDockState=="function"&&requestAnimationFrame(()=>window.TonerApp.syncNavDockState())}window.TonerApp=Object.assign(window.TonerApp||{},{applyPreferences:lt,syncNavUI:ct,updateTabIndicator:Be,renderDashboard:je,renderStories:W,renderIntroDashboard:Bt,renderIntroEmergencyBlock:Ye,renderIntroWeatherBlock:Ze,renderIntroSummaryBlock:Ke,renderIntroFocusBlock:Ge})})();
