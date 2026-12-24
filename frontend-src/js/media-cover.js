(() => {
  const { state, escapeHtml, isSafeHttpUrl, getCategory, getTags, getDigestLink, resolvePublisherDisplayName } =
    window.TonerApp || {};

  const CATEGORY_QUERY_MAP = {
    政策: ["Legislative Yuan building Taipei", "Executive Yuan Taipei building"],
    民生: ["Taipei Metro train", "THSR 700T train Taiwan"],
    社會: ["Taipei cityscape", "Taipei bridge architecture"],
    政治: ["Presidential Office Building Taipei", "Control Yuan Taipei building"],
    科技: ["semiconductor wafer", "silicon microchip"],
    國際: ["United Nations headquarters building", "international container port"],
    焦點: ["Taipei 101 skyline", "Taiwan mountain landscape"],
  };

  const CATEGORY_GRADIENTS = {
    政策: ["#1d2d44", "#3e5c76", "#748cab"],
    民生: ["#5c3d2e", "#8c5e3c", "#b08968"],
    社會: ["#2b2d42", "#4a4e69", "#6c757d"],
    政治: ["#4a1c24", "#72323d", "#9e4756"],
    科技: ["#143642", "#265c6b", "#3a7ca5"],
    國際: ["#1b3b36", "#2f5d50", "#4f7766"],
    預設: ["#23211d", "#464037", "#6b6254"],
  };

  const THUMB_LOW_PX = 330;
  const THUMB_MID_PX = 500;
  const THUMB_HIGH_PX = 960;
  const WIKIMEDIA_THUMB_RE = /^(https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/thumb\/.+?\/)(\d+)(px-[^/?#]+(?:\?.*)?)$/i;
  const CANDIDATE_STORE_KEY = "toner_cover_candidates_v2";
  const CANDIDATE_STORE_TTL_MS = 6 * 60 * 60 * 1000;
  const CANDIDATE_STORE_MAX = 80;

  // 所有預置開源圖庫均經過確認：國內各分類套用台灣代表性刻板印象街景／地標／公共建築，國際新聞採用代表性地標或背景帶國旗場景
  const CURATED_OPEN_SOURCE_FALLBACKS = {
    政策: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Legislative_Yuan_Building_20240626.jpg/500px-Legislative_Yuan_Building_20240626.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/%E8%A1%8C%E6%94%BF%E9%99%A2_%E8%87%BA%E5%8C%97%E5%B8%82_%E5%9C%8B%E5%AE%9A%E5%8F%A4%E8%B9%9F%E8%A1%99%E7%BD%B2_Venation_2.JPG/500px-%E8%A1%8C%E6%94%BF%E9%99%A2_%E8%87%BA%E5%8C%97%E5%B8%82_%E5%9C%8B%E5%AE%9A%E5%8F%A4%E8%B9%9F%E8%A1%99%E7%BD%B2_Venation_2.JPG",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Legislative_Yuan_Assembly_Hall_20240626.jpg/500px-Legislative_Yuan_Assembly_Hall_20240626.jpg",
    ],
    民生: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/East_Entrance_of_Raohe_Street_Night_Market_20170530_night.jpg/500px-East_Entrance_of_Raohe_Street_Night_Market_20170530_night.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/THSR_700T_TR17_20130907.jpg/500px-THSR_700T_TR17_20130907.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/A_Taipei_Metro_C371_train_leaving_Beitou_Station_toward_Xinbeitou_Station.jpg/500px-A_Taipei_Metro_C371_train_leaving_Beitou_Station_toward_Xinbeitou_Station.jpg",
    ],
    社會: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Taipei_Bridge_seen_from_Sanchong_City_20071122.jpg/500px-Taipei_Bridge_seen_from_Sanchong_City_20071122.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/A-mei_Tea_House.jpg/500px-A-mei_Tea_House.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2d/Taipei_Taiwan_Taipei-101-Tower-01.jpg/500px-Taipei_Taiwan_Taipei-101-Tower-01.jpg",
    ],
    政治: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Taipei_Taiwan_Presidential-Office-Building-01.jpg/500px-Taipei_Taiwan_Presidential-Office-Building-01.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/2022%E5%B9%B4%E7%9A%84%E4%B8%AD%E6%AD%A3%E7%B4%80%E5%BF%B5%E5%A0%82.jpg/500px-2022%E5%B9%B4%E7%9A%84%E4%B8%AD%E6%AD%A3%E7%B4%80%E5%BF%B5%E5%A0%82.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Taipei_Taiwan_Presidential-Office-Building-03.jpg/500px-Taipei_Taiwan_Presidential-Office-Building-03.jpg",
    ],
    科技: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/TSMC_Global_R%EF%BC%86D_Center_at_night.jpg/500px-TSMC_Global_R%EF%BC%86D_Center_at_night.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/Micro-chips_wafer_%2869536%29.jpg/500px-Micro-chips_wafer_%2869536%29.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/Wafer_scale_integrated_circuit_on_300_mm_wafer.webp/500px-Wafer_scale_integrated_circuit_on_300_mm_wafer.webp",
    ],
    經濟: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg/500px-Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/TWTC_ITB%2C_TICC%2C_Taipei_101_and_Aurora_Plaza_at_night_%2811049432333%29.jpg/500px-TWTC_ITB%2C_TICC%2C_Taipei_101_and_Aurora_Plaza_at_night_%2811049432333%29.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Cityscape_of_Kaohsiung%2C_Taiwan_202303.jpg/500px-Cityscape_of_Kaohsiung%2C_Taiwan_202303.jpg",
    ],
    金融: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg/500px-Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e8/Taipei_101_from_Xiangshan_20240729.jpg/500px-Taipei_101_from_Xiangshan_20240729.jpg",
    ],
    司法: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Judicial_Yuan_Building_central_20230503.jpg/500px-Judicial_Yuan_Building_central_20230503.jpg",
    ],
    國防: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/ROCN_cheng_kung_class_PFG2-1105_and_PFG2-1101_20050624.jpg/500px-ROCN_cheng_kung_class_PFG2-1105_and_PFG2-1101_20050624.jpg",
    ],
    交通: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/THSR_700T_TR17_20130907.jpg/500px-THSR_700T_TR17_20130907.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Exterior_of_Terminal_1%2C_Taoyuan_Airport_20141230.jpg/500px-Exterior_of_Terminal_1%2C_Taoyuan_Airport_20141230.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/97/Taipei_main_station_exterior_2018.png/500px-Taipei_main_station_exterior_2018.png",
    ],
    醫療: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Taipei%2C_Taiwan_%2851900244972%29_%28cropped%29.jpg/500px-Taipei%2C_Taiwan_%2851900244972%29_%28cropped%29.jpg",
    ],
    教育: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6a/NTU_main_gate_20201212.jpg/500px-NTU_main_gate_20201212.jpg",
    ],
    環境: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/22/A_corner_of_Dapo_Pond.jpg/500px-A_corner_of_Dapo_Pond.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Taichung_Thermal_Power_Plant.JPG/500px-Taichung_Thermal_Power_Plant.JPG",
    ],
    國際: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/da/Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231001_1103_1006.jpg/500px-Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231001_1103_1006.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2226.jpg/500px-Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2226.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2224.jpg/500px-Shore_of_the_East_River_with_Headquarters_of_the_United_Nations%2C_New_York_City%2C_20231005_1131_2224.jpg",
    ],
    焦點: [
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e8/Taipei_101_from_Xiangshan_20240729.jpg/500px-Taipei_101_from_Xiangshan_20240729.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/2022%E5%B9%B4%E7%9A%84%E4%B8%AD%E6%AD%A3%E7%B4%80%E5%BF%B5%E5%A0%82.jpg/500px-2022%E5%B9%B4%E7%9A%84%E4%B8%AD%E6%AD%A3%E7%B4%80%E5%BF%B5%E5%A0%82.jpg",
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/A-mei_Tea_House.jpg/500px-A-mei_Tea_House.jpg",
    ],
  };

  const FREQUENT_COVER_PRESET_KEY = "toner_frequent_cover_presets_v2";
  const COVER_CACHE_STORAGE_NAME = "toner-cover-cache-v1";

  // 高頻新聞主題常用開源圖本地快取清單：改以各國代表性地標、帶國旗建築及分類實景取代純平面國旗
  // tier: 1=具體機構/核心人物, 2=國家+主題細分類, 3=國家代表性地標, 4=國內主題分類代表風景
  const FREQUENT_COVER_PRESETS = [
    {
      id: "trump",
      label: "川普",
      tier: 1,
      re: /川普|特朗普|Donald\s+Trump/i,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/Official_Presidential_Portrait_of_President_Donald_J._Trump_%282025%29.jpg/500px-Official_Presidential_Portrait_of_President_Donald_J._Trump_%282025%29.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/Second_cabinet_of_Donald_Trump_in_August_2025.jpg/500px-Second_cabinet_of_Donald_Trump_in_August_2025.jpg",
      ],
    },
    {
      id: "tsmc",
      label: "台積電",
      tier: 1,
      re: /台積電|臺積電|\bTSMC\b|晶圓代工|先進製程/i,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/TSMC_Global_R%EF%BC%86D_Center_at_night.jpg/500px-TSMC_Global_R%EF%BC%86D_Center_at_night.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/Micro-chips_wafer_%2869536%29.jpg/500px-Micro-chips_wafer_%2869536%29.jpg",
      ],
    },
    {
      id: "presidential_office",
      label: "總統府",
      tier: 1,
      re: /總統府/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Taipei_Taiwan_Presidential-Office-Building-01.jpg/500px-Taipei_Taiwan_Presidential-Office-Building-01.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/75/Taipei_Taiwan_Presidential-Office-Building-03.jpg/500px-Taipei_Taiwan_Presidential-Office-Building-03.jpg",
      ],
    },
    {
      id: "executive_yuan",
      label: "行政院",
      tier: 1,
      re: /行政院|內閣閣揆|政院/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/%E8%A1%8C%E6%94%BF%E9%99%A2_%E8%87%BA%E5%8C%97%E5%B8%82_%E5%9C%8B%E5%AE%9A%E5%8F%A4%E8%B9%9F%E8%A1%99%E7%BD%B2_Venation_2.JPG/500px-%E8%A1%8C%E6%94%BF%E9%99%A2_%E8%87%BA%E5%8C%97%E5%B8%82_%E5%9C%8B%E5%AE%9A%E5%8F%A4%E8%B9%9F%E8%A1%99%E7%BD%B2_Venation_2.JPG",
      ],
    },
    {
      id: "legislative_yuan",
      label: "立法院",
      tier: 1,
      re: /立法院|立院|院會/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Legislative_Yuan_Building_20240626.jpg/500px-Legislative_Yuan_Building_20240626.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Legislative_Yuan_Assembly_Hall_20240626.jpg/500px-Legislative_Yuan_Assembly_Hall_20240626.jpg",
      ],
    },
    {
      id: "judicial_court",
      label: "法院",
      tier: 1,
      re: /司法院|憲法法庭|大法官|最高法院|高等法院|地方法院|法院|檢察署|北檢|地檢/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Judicial_Yuan_Building_central_20230503.jpg/500px-Judicial_Yuan_Building_central_20230503.jpg",
      ],
    },
    // 日本：依漁業海防／經濟通勤／國會政治／富士山與和風老街區分
    {
      id: "jp_maritime",
      label: "日本海防海權",
      tier: 2,
      countryRe: /日本|日方|東京|沖繩|釣魚台|北海道|日本海|台日/,
      topicRe: /漁業|漁船|海權|海防|海域|領海|海保|海上保安|自衛隊|護衛艦|巡視船|海洋|捕魚|核廢水|排海|軍演|防衛/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/JMSDF_01G_PHOTOEX.jpg/500px-JMSDF_01G_PHOTOEX.jpg",
      ],
    },
    {
      id: "jp_econ_commute",
      label: "日本經濟就業交通",
      tier: 2,
      countryRe: /日本|日方|東京|大阪|名古屋|橫濱|日銀|日圓/,
      topicRe: /經濟|就業|薪資|春鬥|職場|通膨|物價|交通|電車|通勤|鐵路|新幹線|JR|山手線|勞動|股市|日經/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Standing_on_the_Yellow_Platform_Line.jpg/500px-Standing_on_the_Yellow_Platform_Line.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/JRE_Shinjuku-STA_South.jpg/500px-JRE_Shinjuku-STA_South.jpg",
      ],
    },
    {
      id: "jp_politics",
      label: "日本政治國會",
      tier: 2,
      countryRe: /日本|日方|東京|日相|日本政府/,
      topicRe: /政治|首相|選舉|內閣|自民黨|國會|眾議院|參議院|執政|外交|政策|法案/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/16/National_Diet_Building_02.jpg/500px-National_Diet_Building_02.jpg",
      ],
    },
    {
      id: "jp_landmark",
      label: "日本富士山與和風老街",
      tier: 3,
      re: /日本|日方|東京|大阪|京都|北海道|台日|日韓|日本政府|日相/,
      titleOnly: true,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/500px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Alley_in_Kawagoe.jpg/500px-Alley_in_Kawagoe.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/%E6%B5%85%E8%8D%89%E5%AF%BA%E5%AE%9D%E8%94%B5%E9%96%8020250719-P1070566.jpg/500px-%E6%B5%85%E8%8D%89%E5%AF%BA%E5%AE%9D%E8%94%B5%E9%96%8020250719-P1070566.jpg",
      ],
    },
    // 美國：依科技矽谷／政策白宮五角大廈／金融華爾街／政治行政團隊與國會區分
    {
      id: "us_tech",
      label: "美國矽谷科技",
      tier: 2,
      countryRe: /美國|美方|矽谷|加州|華府|白宮|輝達|蘋果|微軟|OpenAI|Google|Meta|特斯拉|亞馬遜|Intel|AMD/i,
      topicRe: /科技|AI|人工智慧|晶片|半導體|量子|雲端|軟體|矽谷|算力|資料中心|輝達|蘋果|微軟|OpenAI|Google|Meta/i,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/Aerial_view_of_Apple_Park_dllu.jpg/500px-Aerial_view_of_Apple_Park_dllu.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Silicon_Valley%2C_facing_southward_towards_Downtown_San_Jose%2C_2014_%28cropped%29.jpg/500px-Silicon_Valley%2C_facing_southward_towards_Downtown_San_Jose%2C_2014_%28cropped%29.jpg",
      ],
    },
    {
      id: "us_policy_defense",
      label: "美國白宮五角大廈政策國防",
      tier: 2,
      countryRe: /美國|美方|白宮|華府|五角大廈|美軍|美國國務院|美國國防部|台美/,
      topicRe: /政策|國防|軍事|軍售|軍援|五角大廈|印太|盟友|安全|行政命令|外交|國務院|制裁|出口管制|防衛/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2a/The_Pentagon%2C_Headquarters_of_the_US_Department_of_Defense_%28cropped2%29.jpg/500px-The_Pentagon%2C_Headquarters_of_the_US_Department_of_Defense_%28cropped2%29.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/White_House_north_and_south_sides.jpg/500px-White_House_north_and_south_sides.jpg",
      ],
    },
    {
      id: "us_finance",
      label: "美國華爾街金融",
      tier: 2,
      countryRe: /美國|美方|華爾街|聯準會|Fed|紐約|美股|道瓊|納斯達克|台美|美中/i,
      topicRe: /金融|經濟|股市|美股|美債|利率|通膨|降息|升息|關稅|貿易|匯率|華爾街|銀行|財政|投資|就職|就業|非農/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/New_York_Stock_Exchange_Facade_2015.jpg/500px-New_York_Stock_Exchange_Facade_2015.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Wall_Street_%2855314253740%29.jpg/500px-Wall_Street_%2855314253740%29.jpg",
      ],
    },
    {
      id: "us_politics",
      label: "美國白宮行政團隊與國會政治",
      tier: 2,
      countryRe: /美國|美方|華府|白宮|美國國會/,
      topicRe: /政治|總統|行政團隊|內閣|國會|選舉|大選|眾議院|參議院|執政|議員|白宮/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/Second_cabinet_of_Donald_Trump_in_August_2025.jpg/500px-Second_cabinet_of_Donald_Trump_in_August_2025.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/US_Capitol_west_side.JPG/500px-US_Capitol_west_side.JPG",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/White_House_north_and_south_sides.jpg/500px-White_House_north_and_south_sides.jpg",
      ],
    },
    {
      id: "us_landmark",
      label: "美國白宮與國會代表地標",
      tier: 3,
      re: /美國|美方|白宮|華府|美中|台美|美日|美國國務院/,
      titleOnly: true,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/White_House_north_and_south_sides.jpg/500px-White_House_north_and_south_sides.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/US_Capitol_west_side.JPG/500px-US_Capitol_west_side.JPG",
      ],
    },
    // 韓國：青瓦台政治／釜山首爾經濟／景福宮代表地標
    {
      id: "kr_politics",
      label: "韓國政治與青瓦台",
      tier: 2,
      countryRe: /南韓|韓國|韓方|首爾/,
      topicRe: /政治|總統|國會|執政|彈劾|青瓦台|政策|外交|軍事|國防|北韓|朝鮮|戒嚴/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Blue_House%2C_Seoul_%28cropped%29.jpg/500px-Blue_House%2C_Seoul_%28cropped%29.jpg",
      ],
    },
    {
      id: "kr_econ",
      label: "韓國經濟貿易與港市",
      tier: 2,
      countryRe: /南韓|韓國|韓方|首爾|釜山|三星|現代/,
      topicRe: /經濟|金融|科技|半導體|晶片|出口|貿易|股市|韓元|就業|海運|港口/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/Busan_City_Haeundae_District_%2801%29.jpg/500px-Busan_City_Haeundae_District_%2801%29.jpg",
      ],
    },
    {
      id: "kr_landmark",
      label: "韓國代表性地標景福宮",
      tier: 3,
      re: /南韓|韓國|韓方|首爾|台韓|日韓/,
      titleOnly: true,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg/500px-%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Blue_House%2C_Seoul_%28cropped%29.jpg/500px-Blue_House%2C_Seoul_%28cropped%29.jpg",
      ],
    },
    // 中國：人民大會堂（含國旗背景）／海防軍艦／上海金融天際線
    {
      id: "cn_military",
      label: "中國軍事海域與艦艇",
      tier: 2,
      countryRe: /中國|中共|北京|解放軍|共軍|兩岸|台海/,
      topicRe: /解放軍|共軍|軍機|共機|軍艦|共艦|航母|軍演|海警|海域|台海|海防|軍事|國防|南海|東海/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Chinese_aircraft_carrier_Shandong_in_2019.jpg/500px-Chinese_aircraft_carrier_Shandong_in_2019.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/76/Aircraft_Carrier_Liaoning_CV-16.jpg/500px-Aircraft_Carrier_Liaoning_CV-16.jpg",
      ],
    },
    {
      id: "cn_econ",
      label: "中國上海陸家嘴金融經濟",
      tier: 2,
      countryRe: /中國|中共|北京|上海|深圳|陸企|中企|港股|人民幣/,
      topicRe: /經濟|金融|股市|房市|消費|貿易|出口|關稅|通縮|失業|就業|產業|補貼|製造|金融/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4c/Huangpu_Park_20124-Shanghai_%2832208802494%29.jpg/500px-Huangpu_Park_20124-Shanghai_%2832208802494%29.jpg",
      ],
    },
    {
      id: "cn_landmark",
      label: "北京人民大會堂與天安門地標",
      tier: 3,
      re: /中國|中共|北京|國台辦|兩岸|美中|中日|解放軍|共軍/,
      titleOnly: true,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ef/China_Senate_House.jpg/500px-China_Senate_House.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/20200110_Tiananmen-3.jpg/500px-20200110_Tiananmen-3.jpg",
      ],
    },
    // 台灣外交／雙邊場合（帶國旗外交廳舍與總統府取代純平面國旗）
    {
      id: "tw_diplomacy",
      label: "台灣外交部與代表性地標",
      tier: 3,
      re: /中華民國|國慶|邦交|友邦|外交|使館|台美|台日|台韓|台灣外交|臺灣外交|台灣駐|臺灣駐/,
      titleOnly: true,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Taipei%2C_Taiwan_%2851901216746%29_%28cropped%29.jpg/500px-Taipei%2C_Taiwan_%2851901216746%29_%28cropped%29.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/94/Taipei_Taiwan_Presidential-Office-Building-01.jpg/500px-Taipei_Taiwan_Presidential-Office-Building-01.jpg",
      ],
    },
    // 國內新聞本地代表性刻板印象風景主題
    {
      id: "tw_defense",
      label: "國軍國防艦艇",
      tier: 4,
      re: /國防部|國軍|漢光|軍購|海軍|空軍|海巡|演訓|防衛/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/ROCN_cheng_kung_class_PFG2-1105_and_PFG2-1101_20050624.jpg/500px-ROCN_cheng_kung_class_PFG2-1105_and_PFG2-1101_20050624.jpg",
      ],
    },
    {
      id: "tw_finance",
      label: "台股金融與商辦天際線",
      tier: 4,
      re: /台股|股市|證交所|金管會|金融|銀行|央行|利率|新台幣|ETF|證券|通膨|物價|財政|稅收/i,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/34/Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg/500px-Market_data_on_display_at_Taiwan_Stock_Exchange_20210208.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/TWTC_ITB%2C_TICC%2C_Taipei_101_and_Aurora_Plaza_at_night_%2811049432333%29.jpg/500px-TWTC_ITB%2C_TICC%2C_Taipei_101_and_Aurora_Plaza_at_night_%2811049432333%29.jpg",
      ],
    },
    {
      id: "tw_transport",
      label: "高鐵捷運與航空交通",
      tier: 4,
      re: /高鐵|台鐵|捷運|北捷|桃捷|桃園機場|機場|航空|交通部|通勤|大眾運輸|連假疏運/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/THSR_700T_TR17_20130907.jpg/500px-THSR_700T_TR17_20130907.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Exterior_of_Terminal_1%2C_Taoyuan_Airport_20141230.jpg/500px-Exterior_of_Terminal_1%2C_Taoyuan_Airport_20141230.jpg",
      ],
    },
    {
      id: "tw_medical",
      label: "台灣醫療與衛福",
      tier: 4,
      re: /健保|衛福部|疾管署|醫療|醫院|急診|護理|食藥署|疫苗|疫情|流感|長照/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Taipei%2C_Taiwan_%2851900244972%29_%28cropped%29.jpg/500px-Taipei%2C_Taiwan_%2851900244972%29_%28cropped%29.jpg",
      ],
    },
    {
      id: "tw_education",
      label: "台灣高教與校園",
      tier: 4,
      re: /教育部|大學|校園|學測|分科|國中|國小|高中|教師|校事會議|私校|高教/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6a/NTU_main_gate_20201212.jpg/500px-NTU_main_gate_20201212.jpg",
      ],
    },
    {
      id: "tw_energy",
      label: "台電與台灣能源供電",
      tier: 4,
      re: /台電|電價|停電|供電|電力|發電|核電|核能|綠電|太陽能|風電|電網/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Taichung_Thermal_Power_Plant.JPG/500px-Taichung_Thermal_Power_Plant.JPG",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/Taipower_Headquarters_20221127.jpg/500px-Taipower_Headquarters_20221127.jpg",
      ],
    },
    {
      id: "tw_livelihood",
      label: "台灣夜市餐飲與物價民生",
      tier: 4,
      re: /夜市|餐飲|小吃|美食|商圈|觀光|旅遊|物價|電費|水費|蛋價|菜價|房租/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/East_Entrance_of_Raohe_Street_Night_Market_20170530_night.jpg/500px-East_Entrance_of_Raohe_Street_Night_Market_20170530_night.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/A-mei_Tea_House.jpg/500px-A-mei_Tea_House.jpg",
      ],
    },
    {
      id: "tw_society_urban",
      label: "台北都會橋樑與地方街景",
      tier: 4,
      re: /通勤|機車|交通違規|行人|市政|新北市|台北市|三重|都會|水情|農村|農業|農田/,
      titleOnly: false,
      urls: [
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Taipei_Bridge_seen_from_Sanchong_City_20071122.jpg/500px-Taipei_Bridge_seen_from_Sanchong_City_20071122.jpg",
        "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/22/A_corner_of_Dapo_Pond.jpg/500px-A_corner_of_Dapo_Pond.jpg",
      ],
    },
  ];

  let activePresetsCache = { ref: null, list: null };
  let activeTopicRulesCache = { ref: null, list: null };

  function getCoversConfig() {
    return (typeof window !== "undefined" && window.TonerApp?.state?.siteConfig?.frontend?.covers) || {};
  }

  function compileConfigRegex(pattern, flags = "") {
    const clean = String(pattern || "").trim();
    if (!clean) return null;
    try {
      return new RegExp(clean, String(flags || ""));
    } catch {
      return null;
    }
  }

  function getActiveCategoryQueries() {
    const overrides = getCoversConfig()?.category_queries;
    if (!overrides || typeof overrides !== "object") return CATEGORY_QUERY_MAP;
    return { ...CATEGORY_QUERY_MAP, ...overrides };
  }

  function getActiveCuratedFallbacks() {
    const overrides = getCoversConfig()?.curated_fallbacks;
    if (!overrides || typeof overrides !== "object") return CURATED_OPEN_SOURCE_FALLBACKS;
    return { ...CURATED_OPEN_SOURCE_FALLBACKS, ...overrides };
  }

  function getActiveFrequentPresets() {
    const coversCfg = getCoversConfig();
    if (activePresetsCache.ref === coversCfg) return activePresetsCache.list;

    const rawCustoms = Array.isArray(coversCfg?.frequent_presets) ? coversCfg.frequent_presets : [];
    const customPresets = [];
    for (const item of rawCustoms) {
      if (!item || typeof item !== "object") continue;
      const urls = Array.isArray(item.urls) ? item.urls.map((u) => String(u || "").trim()).filter(Boolean) : [];
      if (!urls.length) continue;
      const flags = String(item.flags || "");
      const re = item.pattern ? compileConfigRegex(item.pattern, flags) : null;
      const countryRe = item.country_pattern ? compileConfigRegex(item.country_pattern, flags) : null;
      const topicRe = item.topic_pattern ? compileConfigRegex(item.topic_pattern, flags) : null;
      if (!re && !(countryRe && topicRe)) continue;
      customPresets.push({
        id: String(item.id || `custom_${customPresets.length}`).trim(),
        label: String(item.label || "").trim(),
        tier: Number(item.tier || 3),
        re,
        countryRe,
        topicRe,
        titleOnly: Boolean(item.titleOnly),
        urls,
        _fromConfig: true,
      });
    }

    let merged = [];
    if (coversCfg?.replace_default_presets === true) {
      const prefixes = Array.isArray(coversCfg.keep_global_preset_prefixes)
        ? coversCfg.keep_global_preset_prefixes.map((p) => String(p || "").trim()).filter(Boolean)
        : [];
      const keptDefaults = prefixes.length
        ? FREQUENT_COVER_PRESETS.filter((p) => prefixes.some((px) => p.id.startsWith(px)))
        : [];
      const customIds = new Set(customPresets.map((p) => p.id));
      merged = [...customPresets, ...keptDefaults.filter((p) => !customIds.has(p.id))];
    } else if (customPresets.length) {
      const customIds = new Set(customPresets.map((p) => p.id));
      merged = [...customPresets, ...FREQUENT_COVER_PRESETS.filter((p) => !customIds.has(p.id))];
    } else {
      merged = FREQUENT_COVER_PRESETS;
    }

    activePresetsCache = { ref: coversCfg, list: merged };
    return merged;
  }

  function syncFrequentPresetsStorage(presetList = FREQUENT_COVER_PRESETS) {
    try {
      const compact = {};
      for (const entry of presetList) {
        compact[entry.id] = entry.urls;
      }
      localStorage.setItem(FREQUENT_COVER_PRESET_KEY, JSON.stringify({ v: 2, presets: compact }));
    } catch {}
  }

  function loadFrequentPresetsOverride() {
    try {
      const raw = localStorage.getItem(FREQUENT_COVER_PRESET_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.v === 2 && parsed.presets ? parsed.presets : null;
    } catch {
      return null;
    }
  }

  syncFrequentPresetsStorage();

  const GENERIC_CATEGORY_SET = new Set([
    "政策", "民生", "社會", "政治", "科技", "國際", "焦點", "未分類",
    "司法", "外交", "市政", "財政", "經濟", "醫療", "國防", "治安", "交通", "教育", "勞動", "環境",
    "金融", "修法", "立法", "行政", "選舉", "國安", "兩岸", "地方", "地方政治", "公共衛生", "時事",
  ]);
  const NON_PHOTO_TOKEN_RE =
    /(?:^|[\/_.-])(commons-logo|wikipedia-logo|wikimedia-logo|mediawiki|favicon|icon|icons|logo|logos|flag_of|coat_of_arms|emblem|seal_of|house_number|diagram|chart|map_of|signature|autograph|infographic|screenshot)(?:[\/_.-]|$)/i;

  // 非人物模式嚴格排除：任何包含案件/爭議/醜聞/選舉/人物風險之標籤都不直接拿去查維基百科
  const RISKY_NON_PERSON_TAG_RE =
    /(?:案|涉|貪|弊|賄|訴|訟|判|刑|押|捕|嫌|犯|死|亡|傷|撞|殺|騙|詐|偷|盜|搶|毒|槍|性|騷|暴|緋|曝|料|民調|罷免|選舉|提名|人選|爭議|風波|衝突|抗議|示威|遊行|陳情|人物|名單|個資|身分|助理費|貪污|圖利|洗錢|洩密)/;

  // 維基百科條目是否為「人物」之判定規則
  const PERSON_WIKI_DESC_RE =
    /(?:政治人物|政治家|立法委員|縣市議員|市議員|縣議員|議員|市長|副市長|縣長|副縣長|總統(?!府)|副總統|行政院長|立法院長|部長|政務官|官員|外交官|軍人|將領|企業家|商人|實業家|創辦人|董事長|執行長|總裁|總經理|藝人|演員|歌手|音樂人|導演|作家|運動員|棒球選手|籃球選手|球員|選手|律師|法官|檢察官|學者|教授|醫師|醫生|記者|主播|網紅|在世人物|\d{4}年出生|\d{4}年逝世|人物|出身|校友|黨員|黨籍|\bpolitician\b|\bactor\b|\bactress\b|\bsinger\b|\bathlete\b|\bplayer\b|\bpresident\b|\bprime minister\b|\bmayor\b|\bminister\b|\blegislator\b|\bsenator\b|\bceo\b|\bfounder\b|\bbiography\b|\bliving people\b)/i;

  const PERSON_EXTRACT_BIRTH_RE =
    /[（(][^）)]{0,45}\d{4}年(?:\d{1,2}月(?:\d{1,2}日)?)?\s*[—–\-－~～]/;

  const PERSON_EXTRACT_ROLE_RE =
    /(?:生於|出生於|逝世於|卒於)\d{4}年|(?:中華民國|台灣|臺灣|美國|日本|中國|南韓|韓國|英國|法國|德國)(?:政治人物|政治家|企業家|男演員|女演員|男歌手|女歌手|歌手|藝人|運動員|律師|學者|官員)/;

  // Wikimedia Commons 檔案與中繼資料嚴格排除：人物、人像、群眾抗議與可識別個資（車牌、證件、簽名、病歷等）
  const COMMONS_PERSON_OR_PII_EN_RE =
    /\b(people|person|persons|human|humans|man|men|woman|women|boy|boys|girl|girls|child|children|kid|kids|baby|family|portrait|portraits|headshot|headshots|selfie|faces|facial|crowd|crowds|protest|protests|protester|protesters|demonstration|demonstrations|rally|rallies|occupy|occupation|student|students|activist|activists|volunteer|volunteers|supporter|supporters|politician|politicians|legislator|legislators|lawmaker|lawmakers|senator|congressman|president|presidents|vice president|prime minister|mayor|mayors|governor|minister|ministers|official|officials|police officer|policeman|soldier|soldiers|suspect|suspects|arrest|mugshot|interview|press conference|speech|speaker|delegates|gathering|ceremony|pedestrian|pedestrians|passenger|passengers|vendor|vendors|worker|workers|actor|actors|actress|singer|singers|celebrity|audience|spectators|tourists|group photo|license plate|number plate|registration plate|vehicle plate|id card|identity card|national id|passport|driver's license|driver license|credit card|bank card|signature|autograph|handwriting|medical record|x-ray|patient|barcode|qr code|house number|social security|mug shot)\b/i;

  const COMMONS_PERSON_OR_PII_ZH_RE =
    /(?:人物|人像|肖像|自拍|人臉|面孔|臉部|人群|群眾|人潮|抗議|遊行|示威|集會|陳情|佔領|占領|學運|社運|記者會|致詞|演講|演說|受訪|會談|會晤|政治人物|立委|立法委員|議員(?!會館)|市長(?!官邸)|縣長|總統(?!府)|副總統|院長|部長|官員|警察|員警|嫌犯|被告|合照|合影|民眾|路人|行人|乘客|旅客|遊客|攤販|工人|球員|選手|藝人|歌手|演員|學生|志工|義工|支持者|農民|勞工|醫護|護理師|車牌|號牌|牌照|身分證|身份證|護照|駕照|健保卡|信用卡|金融卡|簽名|親筆|筆跡|病歷|個資|個人資料|住址|門牌|電話號碼|手機號碼|身分資料)/;

  // 非人物模式：將新聞中的公共機構、基礎設施或科技概念映射為安全無人物／無個資之 Wikimedia Commons 檢索關鍵字
  const NON_PERSON_TOPIC_QUERY_RULES = [
    { re: /司法院|憲法法庭|大法官|最高法院|高等法院|地方法院|法院|法官|判決|裁定|起訴|檢察署|北檢|地檢/, queries: ["Judicial Yuan Taipei", "Constitutional Court Judicial Yuan"] },
    { re: /立法院|國會|總預算|條例|修法|三讀|質詢|法案|特別預算/, queries: ["Legislative Yuan building Taipei"] },
    { re: /行政院|內閣|政院/, queries: ["Executive Yuan Taipei building"] },
    { re: /監察院|彈劾|糾正/, queries: ["Control Yuan Taipei building"] },
    { re: /總統府|國安/, queries: ["Presidential Office Building Taipei"] },
    { re: /外交部|邦交|使館|外交/, queries: ["Ministry of Foreign Affairs Taiwan building"] },
    { re: /國防部|軍購|國軍|漢光|軍事|國防/, queries: ["Ministry of National Defense Taiwan building"] },
    { re: /央行|中央銀行|利率|匯率|新台幣|升息|降息/, queries: ["Central Bank of the Republic of China Taipei"] },
    { re: /台積電|半導體|晶圓|晶片|製程|IC設計/, queries: ["semiconductor wafer", "silicon microchip"] },
    { re: /人工智慧|AI|算力|資料中心|資安|網路安全/, queries: ["server room data center", "silicon microchip"] },
    { re: /高鐵|高鐵局|鐵路|台鐵|捷運|北捷|桃捷|大眾運輸/, queries: ["THSR 700T train Taiwan", "Taipei Metro train"] },
    { re: /桃園機場|航空|班機|民航|機場/, queries: ["Taoyuan International Airport terminal"] },
    { re: /台電|電價|電力|停電|核電|核能|綠電|離岸風電|太陽能|能源/, queries: ["wind turbine Taiwan", "solar power plant"] },
    { re: /水庫|缺水|豪雨|颱風|氣象|地震|防災/, queries: ["Shihmen Dam Taiwan", "Taiwan mountain landscape"] },
    { re: /台股|股市|金融|金管會|銀行|證券|ETF/, queries: ["Taipei 101 skyline"] },
    { re: /聯合國|歐盟|國際|關稅|貿易|港口|海運/, queries: ["United Nations headquarters building", "international container port"] },
  ];

  // 華人常見姓氏（用於驗證國內「單位+職務+具體人名」之首字合法性）
  const CHINESE_SURNAME_SET = new Set(
    (
      "趙錢孫李周吳鄭王馮陳褚衛蔣沈韓楊朱秦尤許何呂施張孔曹嚴華金魏陶姜戚謝鄒喻柏水竇章雲蘇潘葛奚範彭郎魯韋昌馬苗鳳花方俞任袁柳酆鮑史唐費廉岑薛雷賀倪湯滕殷羅畢郝鄔安常樂於時傅皮卞齊康伍余元卜顧孟平黃和穆蕭尹姚邵湛汪祁毛禹狄米貝明臧計伏成戴談宋茅龐熊紀舒屈項祝董梁杜阮藍閔席季麻強賈路婁危江童顏郭梅盛林刁鍾徐邱駱高夏蔡田樊胡凌霍虞萬支柯昝管盧莫經房裘繆干解應宗丁宣賁鄧郁單杭洪包諸左石崔吉鈕龔程嵇邢滑裴陸榮翁荀羊於惠甄麴家封芮羿儲靳汲邴糜松井段富巫烏焦巴弓牧隗山谷車侯宓蓬全郗班仰秋仲伊宮寧仇欒暴甘钭厲戎祖武符劉景詹束龍葉幸司韶郜黎薊薄印宿白懷蒲邰從鄂索咸籍賴卓藺屠蒙池喬陰鬱胥能蒼雙聞莘黨翟譚貢勞逄姬申扶堵冉宰酈雍卻璩桑桂濮牛壽通邊扈燕冀郟浦尚農溫別莊晏柴瞿閻充慕連茹習宦艾魚容向古易慎戈廖庾終暨居衡步都耿滿弘匡國文寇廣祿闕東歐殳沃利蔚越夔隆師鞏厙聶晁勾敖融冷訾辛闞那簡饒空曾毋沙乜養鞠須豐巢關蒯相查後荊紅游竺權逯蓋益桓公萬俟司馬上官歐陽夏侯諸葛聞人東方赫連皇甫尉遲公羊澹臺公冶宗政濮陽淳于單于太叔申屠公孫仲孫軒轅令狐鍾離宇文長孫慕容鮮于閭丘司徒司空亓官司寇仉督子車端木巫馬公西漆雕樂正壤駟公良拓跋夾谷宰父穀梁段干百里東郭南門呼延歸海羊舌微生岳帥緱亢況後有琴梁丘左丘東門西門商牟佘佴伯賞南宮墨哈譙笪年愛陽佟"
    ).split("")
  );

  // 非人名名詞/動詞/副詞/介詞黑名單（避免「立委提案」「市長表示」「國民黨助理費」誤判為人名）
  const NON_NAME_EXACT_SET = new Set([
    "助理", "助理費", "費案", "法案", "草案", "條例", "預算", "特別預算", "委員會", "黨團", "人員", "幕僚", "團隊",
    "代表", "會議", "院會", "選舉", "民調", "罷免", "貪污", "弊案", "問題", "制度", "政策", "公告", "聲明", "報告",
    "今天", "昨天", "明天", "日前", "近日", "目前", "未來", "上午", "下午", "晚間", "清晨", "今年", "去年", "明年",
    "共同", "一起", "大家", "所有", "部分", "相關", "地方", "中央", "政府", "台灣", "臺灣", "中國", "美國", "日本",
    "台北", "臺北", "新北", "桃園", "台中", "臺中", "台南", "臺南", "高雄", "新竹", "彰化", "屏東", "花蓮", "台東",
    "宜蘭", "基隆", "嘉義", "苗栗", "雲林", "南投", "澎湖", "金門", "連江", "國民黨", "民進黨", "民眾黨", "立法院",
    "行政院", "司法院", "監察院", "考試院", "總統府", "發言人", "秘書長", "辦公室", "候補", "候選人", "參選人",
    "男子", "女子", "先生", "小姐", "女士", "醫師", "律師", "老師", "教授", "民眾", "市民", "網友", "嫌犯", "被告",
    "原告", "證人", "死者", "傷者", "駕駛", "乘客", "行人", "記者", "主播", "表示", "指出", "強調", "認為", "呼籲",
    "批評", "質疑", "回應", "說明", "宣布", "裁示", "起訴", "判刑", "交保", "聲押", "羈押", "收押", "偵辦", "調查",
    "審理", "審查", "通過", "提案", "質詢", "表決", "抗議", "要求", "建議", "反駁", "否認", "承認", "坦承", "出席",
    "主持", "接見", "視察", "拜會", "訪問", "會晤", "辭職", "請辭", "下台", "停職", "復職", "解職", "當選", "連任",
    "陳述", "高喊", "馬上", "周遭", "方才", "謝絕", "許諾", "張貼", "嚴正", "金額", "金融", "金援", "方案", "文件",
    "曾經", "白紙", "白色", "林立", "周知", "宣布", "宣告", "宣示", "宣判", "宣讀", "經濟", "國防", "外交", "內政",
    "財政", "法務", "交通", "教育", "勞動", "衛福", "環境", "文化", "農業", "數位", "數發", "科技", "治安", "司法",
    "憲法", "民生", "國安", "兩岸", "國際", "社會", "醫療", "能源", "國發", "陸委", "金管", "海委", "僑委", "原民",
    "客委", "退輔", "中選", "公平", "通傳", "國科", "警政", "消防", "移民", "海巡", "國健", "疾管", "食藥", "健保",
    "民航", "觀光", "氣象", "檢察", "中華", "台積", "輝達", "鴻海", "聯發", "立院", "政院", "監院", "考院", "司院",
  ]);

  const STOP_SINGLE_CHARS = new Set(
    "的了是在和與及將對被把讓給由從向於為因但而且並或雖若則就卻也都很更最曾已正要會能可應須不沒無未非別請案等稱說指批喊問赴抵返獲遭涉".split("")
  );

  const COMPOUND_SURNAME_SET = new Set([
    "歐陽", "司馬", "上官", "諸葛", "夏侯", "皇甫", "東方", "令狐", "公孫", "端木", "慕容", "宇文",
    "長孫", "司徒", "司空", "南宮", "尉遲", "鍾離", "申屠", "軒轅", "范姜", "張簡", "司寇", "太史",
  ]);

  const STOP_BIGRAMS = new Set([
    "表示", "指出", "強調", "認為", "呼籲", "批評", "質疑", "回應", "說明", "宣布", "宣告", "宣示", "宣判",
    "裁示", "裁定", "判決", "起訴", "求刑", "判刑", "交保", "聲押", "羈押", "收押", "偵辦", "調查", "審理",
    "審查", "審議", "通過", "提案", "質詢", "答詢", "備詢", "表決", "抗議", "要求", "建議", "警告", "提醒",
    "重申", "決議", "反駁", "駁斥", "否認", "承認", "坦承", "揭露", "公布", "發布", "提出", "報告", "出席",
    "缺席", "主持", "接見", "視察", "訪視", "拜會", "訪問", "會晤", "會見", "簽署", "簽約", "啟動", "成立",
    "解散", "辭職", "請辭", "下台", "停職", "復職", "解職", "免職", "撤職", "彈劾", "罷免", "當選", "連任",
    "落選", "參選", "退選", "競選", "就任", "卸任", "接任", "轉任", "兼任", "升任", "調任", "今天", "昨日",
    "昨天", "今日", "明天", "明日", "日前", "近日", "稍早", "上午", "下午", "晚間", "清晨", "目前", "今年",
    "去年", "明年", "團隊", "辦公", "陣營", "幕僚", "助理", "秘書", "家人", "律師", "等人", "提到", "談到",
    "提及", "談及", "問及", "點名", "點出", "痛批", "怒批", "砲轟", "抨擊", "反擊", "回擊", "澄清", "致歉",
    "道歉", "承諾", "保證", "證實", "證稱", "供稱", "辯稱", "主張", "促請", "敦促", "指示", "下令", "核定",
    "拍板", "召開", "召集", "召回", "參加", "率團", "率領", "帶領", "陪同", "前往", "抵達", "返回", "出訪",
    "勘災", "慰問", "對話", "通話", "致電", "發文", "受訪", "接受", "答覆", "回覆", "認罪", "獲判", "遭判",
    "被控", "涉嫌", "涉犯", "涉入", "遭檢", "遭羈", "遭押", "遭起", "獲交", "陳述", "高喊", "馬上", "周遭",
    "方才", "謝絕", "許諾", "張貼", "嚴正", "金額", "金融", "金援", "方案", "文件", "曾經", "對此", "針對",
    "關於", "以及", "同時", "並且", "然而", "不過", "雖然", "因為", "所以", "如果", "只要", "已經", "正在",
    "將會", "可能", "應該", "親自", "率先", "再度", "再次", "持續", "繼續", "正式", "公開", "決定", "確定",
    "透露", "坦言", "直言", "反對", "贊成", "支持", "同意", "拒絕", "否決", "駁回", "批准", "核准", "開庭",
    "出庭", "到庭", "到場", "現身", "檢討", "修正", "修改", "擬定", "研擬", "制定", "訂定", "推行", "推動",
    "實施", "執行", "落實", "發言", "致詞", "演說", "演講", "預期", "預計", "預料", "計畫", "計劃",
    "訪台", "訪美", "訪日", "訪中", "訪歐", "抵台", "返台", "來台", "赴台", "赴美", "赴日", "赴中",
    "赴歐", "出面", "見證", "致意", "視訊", "會見", "出席", "公開",
  ]);

  const FOREIGN_UNIT_RE =
    /^(?:美國|日本|南韓|韓國|北韓|朝鮮|中國|中共|中華人民共和國|俄羅斯|俄國|烏克蘭|英國|法國|德國|加拿大|澳洲|紐西蘭|印度|以色列|巴勒斯坦|伊朗|沙烏地阿拉伯|土耳其|新加坡|菲律賓|越南|泰國|馬來西亞|印尼|歐盟|聯合國|北約|世衛|WHO|輝達|NVIDIA|蘋果|Apple|微軟|Microsoft|谷歌|Google|Meta|亞馬遜|Amazon|特斯拉|Tesla|OpenAI|Anthropic|AMD|超微|英特爾|Intel|三星|Samsung)/i;

  // 具體「單位＋職務」匹配規則
  const NATIONAL_TOP_ROLES =
    "行政院副院長|行政院長|立法院副院長|立法院長|司法院副院長|司法院長|監察副院長|監察院長|考試副院長|考試院長|國防部長|外交部長|內政部長|財政部長|經濟部長|法務部長|交通部長|教育部長|勞動部長|衛福部長|環境部長|文化部長|農業部長|數位部長|數發部長|國發會主委|陸委會主委|金管會主委|退輔會主委|僑委會主委|原民會主委|客委會主委|中選會主委|公平會主委|通傳會主委|NCC主委|海委會主委|工程會主委|國科會主委|主計長|審計長|人事長|央行總裁|檢察總長|國安會秘書長|國安局長|調查局長|警政署長|消防署長|移民署長|海巡署長|國健署長|疾管署長|食藥署長|健保署長|民航局長|觀光署長|氣象署長|中研院長|故宮院長|行政院發言人|總統府發言人|副總統|總統";

  const GEO_UNITS =
    "(?:臺北|台北|新北|桃園|臺中|台中|臺南|台南|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|臺東|台東|澎湖|金門|連江)(?:市|縣)?";
  const GEO_ROLES =
    "副市長|市長|副縣長|縣長|副議長|議長|市議員|縣議員|議員|秘書長|發言人|警察局長|教育局長|衛生局長|交通局長|財政局長|環保局長|工務局長|地政局長|社會局長|民政局長|文化局長|觀光局長|法制局長|消防局長|局長|處長";

  const PARTY_UNITS =
    "(?:中國國民黨|國民黨|民主進步黨|民進黨|台灣民眾黨|民眾黨|時代力量|台灣基進|基進黨|親民黨|新黨)(?:立法院?黨團|黨團|中央|市黨部|縣黨部)?";
  const PARTY_ROLES =
    "首席副書記長|副書記長|書記長|副秘書長|秘書長|幹事長|副主席|主席|黨主席|發言人|副總召|總召|不分區立委|區域立委|立法委員|立委|市議員|縣議員|議員|中常委";

  const AGENCY_UNITS =
    "[\\u4e00-\\u9fff]{1,6}(?:部|會|署|局|處|院|地檢署|高檢署|檢察署|地方法院|高等法院|最高法院|法院|議會|公所)";
  const AGENCY_ROLES =
    "政務次長|常務次長|副部長|部長|次長|副主委|主委|副署長|署長|副局長|局長|副處長|處長|副司長|司長|副院長|院長|主任檢察官|檢察長|檢察官|審判長|大法官|法官|主任|發言人|秘書長";

  const FOREIGN_UNITS =
    "(?:美國|日本|南韓|韓國|北韓|朝鮮|中國|中共|中華人民共和國|俄羅斯|俄國|烏克蘭|英國|法國|德國|加拿大|澳洲|紐西蘭|印度|以色列|巴勒斯坦|伊朗|沙烏地阿拉伯|土耳其|新加坡|菲律賓|越南|泰國|馬來西亞|印尼|歐盟|聯合國|北約|世衛|WHO)";
  const FOREIGN_ROLES =
    "眾議院議長|國務院總理|國家主席|國防部長|外交部長|商務部長|貿易代表|在台協會處長|AIT處長|駐台代表|執委會主席|總書記|國務卿|副總統|總統|副首相|首相|副總理|總理|參議員|眾議員|秘書長|財長|議長|主席|大使|代表";

  const CORP_UNITS =
    "(?:台積電|鴻海|聯發科|華碩|宏碁|廣達|緯創|台達電|日月光|聯電|長榮海運|長榮航|長榮|陽明|萬海|華航|富邦|國泰|中信|玉山|兆豐|台電|中油|台糖|中鋼|中華電信|中華電|台鐵|高鐵|北捷|桃捷|高捷|輝達|NVIDIA|蘋果|Apple|微軟|Microsoft|谷歌|Google|Meta|亞馬遜|Amazon|特斯拉|Tesla|OpenAI|Anthropic|超微|AMD|英特爾|Intel|三星|Samsung|[\\u4e00-\\u9fffA-Za-z0-9]{2,10}(?:公司|集團|銀行|金控|電子|半導體|航空|海運|電信|大學|醫院|基金會|協會|公會))";
  const CORP_ROLES =
    "創辦人兼董事長|共同創辦人|創辦人|副董事長|董事長|副執行長|執行長|副總裁|總裁|副總經理|總經理|社長|校長|院長|理事長|秘書長|會長|總編輯|發言人";

  const SUFFIX_ROLES =
    "行政院長|立法院長|司法院長|監察院長|考試院長|檢察總長|立法委員|副總統|總統|國務卿|副市長|市長|副縣長|縣長|副議長|議長|董事長|執行長|總裁|首相|總理|部長|主委|署長|局長|立委|議員|主席|秘書長";

  const UNIT_ROLE_PREFIX_RE = new RegExp(
    `(?:前|現任|代理|準|候任|時任)?(?:(${NATIONAL_TOP_ROLES})|(${GEO_UNITS})(${GEO_ROLES})|(${PARTY_UNITS})(${PARTY_ROLES})|(${FOREIGN_UNITS})(${FOREIGN_ROLES})|(${CORP_UNITS})(${CORP_ROLES})|(${AGENCY_UNITS})(${AGENCY_ROLES}))\\s{0,2}([\\u4e00-\\u9fff]{2,7}(?:[·・][\\u4e00-\\u9fff]{1,5})?)`,
    "g"
  );

  const NAME_ROLE_SUFFIX_RE = new RegExp(
    `(?:^|[\\s，、。；：「」『』（）()\\[\\]【】])(?:前|現任|代理|準|候任|時任)?([\\u4e00-\\u9fff]{2,4}(?:[·・][\\u4e00-\\u9fff]{1,4})?)\\s{0,1}(${SUFFIX_ROLES})(?=[\\s，、。；：「」『』（）()\\[\\]【】\\u4e00-\\u9fff]|$)`,
    "g"
  );

  const COMMONS_LIST_CACHE = new Map();
  const COMMONS_FILE_SAFETY_CACHE = new Map();
  const WIKI_TAG_CACHE = new Map();
  const WIKI_PERSON_CACHE = new Map();
  const INFLIGHT_QUERY_MAP = new Map();
  const COVER_CANDIDATES_CACHE = new Map();
  const COVER_RESULT_CACHE = new Map();
  const FAILED_URL_SET = new Set();
  const LOADED_IMG_SET = new Set();
  const PRELOAD_IMG_PROMISES = new Map();

  let activeApiCount = 0;
  const apiQueue = [];
  const MAX_CONCURRENT_API = 3;

  let activeImgPreloadCount = 0;
  const imgPreloadQueue = [];
  const MAX_CONCURRENT_IMG_PRELOAD = 3;
  let candidatePersistTimer = null;

  function loadPersistedCandidates() {
    try {
      const raw = sessionStorage.getItem(CANDIDATE_STORE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      const now = Date.now();
      for (const [k, entry] of Object.entries(parsed)) {
        if (entry && Array.isArray(entry.urls) && entry.urls.length && now - Number(entry.ts || 0) < CANDIDATE_STORE_TTL_MS) {
          COVER_CANDIDATES_CACHE.set(k, entry.urls);
        }
      }
    } catch {}
  }

  function schedulePersistCandidates() {
    if (candidatePersistTimer !== null) return;
    candidatePersistTimer = setTimeout(() => {
      candidatePersistTimer = null;
      try {
        const entries = [...COVER_CANDIDATES_CACHE.entries()].slice(-CANDIDATE_STORE_MAX);
        const now = Date.now();
        const obj = {};
        for (const [k, urls] of entries) {
          if (Array.isArray(urls) && urls.length) {
            obj[k] = { ts: now, urls: urls.slice(0, 6) };
          }
        }
        sessionStorage.setItem(CANDIDATE_STORE_KEY, JSON.stringify(obj));
      } catch {}
    }, 350);
  }

  loadPersistedCandidates();

  function isLowBandwidthMode() {
    try {
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (!conn) return false;
      if (conn.saveData) return true;
      return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
    } catch {
      return false;
    }
  }

  function toWikimediaThumbWidth(url, targetWidth = THUMB_LOW_PX) {
    const clean = String(url || "").trim();
    if (!clean) return "";
    const w = Math.max(200, Number(targetWidth) || THUMB_LOW_PX);
    const match = clean.match(WIKIMEDIA_THUMB_RE);
    if (!match) return clean;
    const origWidth = Number(match[2]);
    if (Number.isFinite(origWidth) && origWidth <= w && origWidth >= THUMB_LOW_PX) {
      return clean;
    }
    return `${match[1]}${w}${match[3]}`;
  }

  function buildProgressiveUrlsForCandidate(rawUrl, { isHero = false, cardWidth = 0 } = {}) {
    const clean = String(rawUrl || "").trim();
    if (!clean) return { lowUrl: "", highUrl: "" };

    const isWikiThumb = WIKIMEDIA_THUMB_RE.test(clean);
    if (!isWikiThumb) {
      return { lowUrl: clean, highUrl: "" };
    }

    const lowUrl = toWikimediaThumbWidth(clean, THUMB_LOW_PX);
    if (isLowBandwidthMode()) {
      return { lowUrl, highUrl: "" };
    }

    const dpr = Math.min(2, Number(window.devicePixelRatio) || 1);
    const effWidth = cardWidth > 0 ? cardWidth * dpr : isHero ? 680 * dpr : 360 * dpr;
    let targetHigh = "";
    if (isHero) {
      targetHigh = effWidth > 560 ? THUMB_HIGH_PX : THUMB_MID_PX;
    } else if (effWidth > 380) {
      targetHigh = THUMB_MID_PX;
    }

    const highUrl = targetHigh ? toWikimediaThumbWidth(clean, targetHigh) : "";
    return {
      lowUrl,
      highUrl: highUrl && highUrl !== lowUrl ? highUrl : "",
    };
  }

  function preloadImageUrl(url, { priority = "low" } = {}) {
    const clean = String(url || "").trim();
    if (!clean || FAILED_URL_SET.has(clean)) return Promise.resolve(false);
    if (LOADED_IMG_SET.has(clean)) return Promise.resolve(true);
    if (PRELOAD_IMG_PROMISES.has(clean)) return PRELOAD_IMG_PROMISES.get(clean);

    const promise = new Promise((resolve) => {
      const startLoad = () => {
        activeImgPreloadCount += 1;
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.decoding = "async";
        if ("fetchPriority" in img) {
          img.fetchPriority = priority === "high" ? "high" : "low";
        }
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          activeImgPreloadCount = Math.max(0, activeImgPreloadCount - 1);
          PRELOAD_IMG_PROMISES.delete(clean);
          if (ok) LOADED_IMG_SET.add(clean);
          else FAILED_URL_SET.add(clean);
          if (imgPreloadQueue.length > 0) {
            const next = imgPreloadQueue.shift();
            if (next) next();
          }
          resolve(ok);
        };
        const timer = setTimeout(() => finish(false), 7500);
        img.onload = () => {
          clearTimeout(timer);
          finish(img.naturalWidth > 1 && img.naturalHeight > 1);
        };
        img.onerror = () => {
          clearTimeout(timer);
          finish(false);
        };
        img.src = clean;
      };

      if (priority === "high" || activeImgPreloadCount < MAX_CONCURRENT_IMG_PRELOAD) {
        startLoad();
      } else {
        imgPreloadQueue.push(startLoad);
      }
    });

    PRELOAD_IMG_PROMISES.set(clean, promise);
    return promise;
  }

  function runWithApiThrottle(taskFn) {
    return new Promise((resolve, reject) => {
      const exec = async () => {
        activeApiCount += 1;
        try {
          resolve(await taskFn());
        } catch (err) {
          reject(err);
        } finally {
          activeApiCount = Math.max(0, activeApiCount - 1);
          if (apiQueue.length > 0) {
            const next = apiQueue.shift();
            if (next) next();
          }
        }
      };

      if (activeApiCount < MAX_CONCURRENT_API) {
        exec();
      } else {
        apiQueue.push(exec);
      }
    });
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function hashText(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function stripHtmlTags(raw) {
    return String(raw || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeTaiwanChars(str) {
    return String(str || "").replace(/臺/g, "台");
  }

  function getCategoryGradient(cat) {
    return CATEGORY_GRADIENTS[cat] || CATEGORY_GRADIENTS["預設"];
  }

  function getCuratedPhotoUrl(cat = "焦點", seedKey = "") {
    const fallbacks = getActiveCuratedFallbacks();
    const pool = fallbacks[cat] || fallbacks["焦點"] || CURATED_OPEN_SOURCE_FALLBACKS["焦點"];
    const idx = hashText(seedKey || cat) % pool.length;
    return pool[idx] || pool[0];
  }

  function getCuratedPool(cat = "焦點", seedKey = "") {
    const fallbacks = getActiveCuratedFallbacks();
    const pool = fallbacks[cat] || fallbacks["焦點"] || CURATED_OPEN_SOURCE_FALLBACKS["焦點"];
    const offset = hashText(seedKey || cat) % pool.length;
    return [...pool.slice(offset), ...pool.slice(0, offset)];
  }

  function isUsablePhotoUrl(url, mime = "") {
    const clean = String(url || "").trim();
    if (!clean || (isSafeHttpUrl && !isSafeHttpUrl(clean))) return false;
    const lowerUrl = clean.toLowerCase();
    if (lowerUrl.includes(".svg") || NON_PHOTO_TOKEN_RE.test(lowerUrl)) return false;
    const lowerMime = String(mime || "").toLowerCase();
    if (
      lowerMime &&
      !lowerMime.includes("jpeg") &&
      !lowerMime.includes("jpg") &&
      !lowerMime.includes("png") &&
      !lowerMime.includes("webp")
    ) {
      return false;
    }
    return true;
  }

  function hasPersonOrPiiRiskText(text) {
    const s = stripHtmlTags(text);
    if (!s) return false;
    return COMMONS_PERSON_OR_PII_EN_RE.test(s) || COMMONS_PERSON_OR_PII_ZH_RE.test(s);
  }

  function isPersonWikiPage(page) {
    if (!page || typeof page !== "object") return false;
    const descList = Array.isArray(page?.terms?.description) ? page.terms.description : [];
    const catList = Array.isArray(page?.categories) ? page.categories.map((c) => c?.title || "") : [];
    const extract = String(page?.extract || "");
    const title = String(page?.title || "");

    const combinedMeta = `${descList.join(" ")} ${catList.join(" ")}`;
    if (PERSON_WIKI_DESC_RE.test(combinedMeta)) return true;
    if (PERSON_EXTRACT_BIRTH_RE.test(extract)) return true;
    if (PERSON_EXTRACT_ROLE_RE.test(extract)) return true;
    if (/(?:案|事件)$/.test(title) && /(?:涉貪|助理費|政治人物|市長|立委|議員)/.test(`${extract} ${combinedMeta}`)) {
      return true;
    }
    return false;
  }

  function isCommonsPageSafeNonPersonNonPii(page) {
    if (!page || typeof page !== "object") return false;
    const title = String(page.title || "").replace(/^File:/i, "");
    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
    const ext = info?.extmetadata || {};
    const catsFromProp = Array.isArray(page.categories)
      ? page.categories.map((c) => String(c?.title || "").replace(/^Category:/i, "")).join(" ")
      : "";
    const catsFromExt = String(ext?.Categories?.value || "").replace(/\|/g, " ");
    const desc = String(ext?.ImageDescription?.value || "");
    const objName = String(ext?.ObjectName?.value || "");

    if (hasPersonOrPiiRiskText(`${title} ${catsFromProp} ${catsFromExt} ${desc} ${objName}`)) {
      return false;
    }
    return true;
  }

  // 清洗並截斷候選中文人名（切除緊接在後的動詞、時間詞、介詞、助詞）
  function sanitizeCandidatePersonName(rawChunk, { isForeignContext = false } = {}) {
    const chunk = String(rawChunk || "").trim();
    if (!chunk) return "";

    // 若開頭就是非人名動詞/名詞片語，立即排除
    const lead2 = chunk.slice(0, 2);
    if (NON_NAME_EXACT_SET.has(lead2) || STOP_BIGRAMS.has(lead2)) return "";
    if (STOP_SINGLE_CHARS.has(chunk[0])) return "";

    // 若包含中點（外文譯名），分段檢查
    if (chunk.includes("·") || chunk.includes("・")) {
      const parts = chunk.split(/[·・]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length === 2 && parts[0].length >= 1 && parts[1].length >= 1) {
        const last = sanitizeCandidatePersonName(parts[1], { isForeignContext: true });
        if (last) return `${parts[0]}·${last}`;
      }
      return "";
    }

    // 逐步掃描 2~4（外文可至 6）字，一旦遇到停用字或常見動詞/時間詞雙字組即截斷
    const maxLen = isForeignContext ? Math.min(6, chunk.length) : Math.min(4, chunk.length);
    let end = 0;
    for (let i = 0; i < maxLen; i += 1) {
      const ch = chunk[i];
      if (i >= 2) {
        if (STOP_SINGLE_CHARS.has(ch)) break;
        const bi = chunk.slice(i, i + 2);
        if (STOP_BIGRAMS.has(bi)) break;
        // 例：「今」「昨」「明」等時間起頭
        if (i >= 2 && /[昨今明前當該並且或與及]/.test(ch)) break;
      }
      end = i + 1;
    }

    let name = chunk.slice(0, end).trim();
    // 若 4 字但最後 1 字為常見結尾副詞/動詞字（「等」「稱」「指」「批」「喊」「赴」「與」），切回 3 字
    if (name.length === 4 && STOP_SINGLE_CHARS.has(name[3])) {
      name = name.slice(0, 3);
    }
    if (name.length === 3 && STOP_SINGLE_CHARS.has(name[2])) {
      name = name.slice(0, 2);
    }

    if (name.length < 2) return "";
    if (!isForeignContext && name.length > 4) return "";
    if (NON_NAME_EXACT_SET.has(name) || STOP_BIGRAMS.has(name)) return "";
    if (/(?:案|黨|部|會|署|局|院|府|市|縣|國|界|法|案|費|員|姓|某)$/.test(name)) return "";

    // 國內人士須具合法姓氏字首；非複姓或雙姓之一般中文姓名上限為 3 字，避免連帶吃到後方動詞首字
    if (!isForeignContext) {
      const first1 = name[0];
      const first2 = name.slice(0, 2);
      if (!CHINESE_SURNAME_SET.has(first1) && !COMPOUND_SURNAME_SET.has(first2)) {
        return "";
      }
      if (name.length === 4 && !COMPOUND_SURNAME_SET.has(first2) && !(CHINESE_SURNAME_SET.has(name[0]) && CHINESE_SURNAME_SET.has(name[1]))) {
        name = name.slice(0, 3);
      }
    }

    return name;
  }

  function collectTextSegmentsFromItem(item) {
    if (!item || typeof item !== "object") return [];
    const segs = [];
    const pushSeg = (txt, tier) => {
      const s = String(txt || "").replace(/\r\n/g, "\n").trim();
      if (s) segs.push({ text: s, tier });
    };

    pushSeg(item.issue_title || item.title, 1);
    pushSeg(item.background || item.digest || item.summary || item.context || item.latest_observation, 2);

    if (Array.isArray(item.updates)) {
      for (const u of item.updates) {
        if (u && typeof u === "object") pushSeg(u.update_note || u.summary, 2);
      }
    }

    if (item.perspectives && typeof item.perspectives === "object") {
      if (Array.isArray(item.perspectives)) {
        for (const p of item.perspectives) {
          if (p && typeof p === "object") {
            pushSeg(p.actor || "", 2);
            if (Array.isArray(p.points)) {
              for (const pt of p.points) pushSeg(pt, 2);
            }
            if (p.content || p.stance) pushSeg(p.content || p.stance, 2);
          }
        }
      } else {
        for (const side of [item.perspectives.side_a, item.perspectives.side_b]) {
          if (!side || typeof side !== "object") continue;
          pushSeg(side.label, 2);
          if (Array.isArray(side.points)) {
            for (const pt of side.points) pushSeg(pt, 2);
          }
        }
      }
    }
    return segs;
  }

  // 解析新聞內文是否含有「具體人名 + 單位職務等可以明確辨識的人」
  function extractIdentifiablePersons(item) {
    const segments = collectTextSegmentsFromItem(item);
    const found = [];
    const seenNames = new Set();

    const addPerson = (name, unit, role, tier) => {
      const cleanName = String(name || "").trim();
      if (!cleanName || seenNames.has(cleanName)) return;
      seenNames.add(cleanName);
      found.push({
        name: cleanName,
        unit: String(unit || "").trim(),
        role: String(role || "").trim(),
        tier,
      });
    };

    for (const { text, tier } of segments) {
      const coveredSpans = [];

      // 1. [單位][職務] + [人名]
      UNIT_ROLE_PREFIX_RE.lastIndex = 0;
      let m;
      while ((m = UNIT_ROLE_PREFIX_RE.exec(text)) !== null) {
        const natRole = m[1] || "";
        const unit = m[2] || m[4] || m[6] || m[8] || m[10] || "";
        const role = natRole || m[3] || m[5] || m[7] || m[9] || m[11] || "";
        const rawNameChunk = m[12] || "";
        const isForeign = FOREIGN_UNIT_RE.test(unit) || /^(?:首相|總理|國務卿|參議員|眾議員)$/.test(role);
        const name = sanitizeCandidatePersonName(rawNameChunk, { isForeignContext: isForeign });
        if (name) {
          addPerson(name, unit || role, role, tier);
          coveredSpans.push([m.index, m.index + m[0].length]);
        }
      }

      // 2. [人名] + [職務]（避免重複切到已匹配「單位＋職務」中的單位詞，如「經濟部長」）
      NAME_ROLE_SUFFIX_RE.lastIndex = 0;
      while ((m = NAME_ROLE_SUFFIX_RE.exec(text)) !== null) {
        const matchStart = m.index;
        const matchEnd = m.index + m[0].length;
        const overlapsPrefix = coveredSpans.some(([s, e]) => matchStart < e && matchEnd > s);
        if (overlapsPrefix) continue;

        const rawNameChunk = m[1] || "";
        const role = m[2] || "";
        const isForeign = /^(?:首相|總理|國務卿)$/.test(role);
        const name = sanitizeCandidatePersonName(rawNameChunk, { isForeignContext: isForeign });
        if (name && name.length >= 2) {
          addPerson(name, role, role, tier);
        }
      }
    }

    found.sort((a, b) => a.tier - b.tier);
    return found;
  }

  function matchesPersonUnitRole(personRef, page) {
    const descList = Array.isArray(page?.terms?.description) ? page.terms.description : [];
    const catList = Array.isArray(page?.categories) ? page.categories.map((c) => c?.title || "") : [];
    const extract = String(page?.extract || "");
    const title = String(page?.title || "");
    const wikiCtx = normalizeTaiwanChars(`${title} ${descList.join(" ")} ${catList.join(" ")} ${extract}`);

    const unit = normalizeTaiwanChars(personRef?.unit || "");
    const role = normalizeTaiwanChars(personRef?.role || "");

    // 若單位字串夠明確（>= 2 字且不等於職務詞本身），直接檢查條目是否提及該單位或城市/政黨/企業
    const cleanUnit = unit.replace(/[市縣]$/, "");
    const hasUnitOverlap = cleanUnit.length >= 2 && cleanUnit !== role && wikiCtx.includes(cleanUnit);

    const isPoliticalOrGovRole =
      /(?:總統|院長|部長|次長|市長|縣長|議長|議員|立委|主席|總召|幹事長|書記長|秘書長|發言人|主委|署長|局長|處長|司長|總裁|檢察|法官|大使|代表|首相|總理|國務卿)/.test(
        `${unit}${role}`
      );
    const isCorpOrAcademicRole =
      /(?:董事長|執行長|總裁|總經理|創辦人|社長|校長|院長|教授|理事長|總編輯)/.test(role);

    if (hasUnitOverlap) {
      if (isPoliticalOrGovRole) {
        return /(?:政治|政黨|立法委員|議員|市長|縣長|總統|院長|部長|官員|檢察|法官|司法|首長|國會|議會|首相|總理|國務卿|外交)/.test(wikiCtx);
      }
      if (isCorpOrAcademicRole) {
        return /(?:企業|公司|集團|執行長|董事長|總裁|創辦人|工程師|商業|科技|大學|校長|教授|學者|院長)/.test(wikiCtx);
      }
      return true;
    }

    if (isPoliticalOrGovRole) {
      return /(?:政治人物|政治家|立法委員|縣市議員|市長|縣長|總統|副總統|行政院長|立法院長|部長|官員|檢察|法官|司法|首相|總理|國務卿)/.test(
        wikiCtx
      );
    }
    if (isCorpOrAcademicRole) {
      return /(?:企業家|執行長|董事長|總裁|創辦人|工程師|校長|教授|學者)/.test(wikiCtx);
    }
    return false;
  }

  function wikiPageMatchesPersonName(page, expectedName) {
    if (!page || !expectedName) return false;
    const normExpected = normalizeTaiwanChars(expectedName).replace(/[·・]/g, "");
    const cleanTitle = normalizeTaiwanChars(String(page.title || "").replace(/\s*[（(][^）)]*[）)]$/, "").trim());
    const cleanTitleNoDot = cleanTitle.replace(/[·・]/g, "");

    if (cleanTitleNoDot === normExpected || cleanTitleNoDot.endsWith(normExpected)) {
      return true;
    }

    const labels = Array.isArray(page?.terms?.label) ? page.terms.label : [];
    const aliases = Array.isArray(page?.terms?.alias) ? page.terms.alias : [];
    for (const alt of [...labels, ...aliases]) {
      const normAlt = normalizeTaiwanChars(String(alt || "")).replace(/[·・]/g, "").trim();
      if (normAlt === normExpected || normAlt.endsWith(normExpected)) {
        return true;
      }
    }
    return false;
  }

  // 驗證一組 Wikimedia Commons 檔案是否皆為「非人物且無可識別個資」
  async function filterSafeNonPersonCommonsFiles(filePairs) {
    // filePairs: [{ fileTitle: "File:xxx.jpg", url: "https://..." }]
    const cleanPairs = (filePairs || []).filter((p) => p && p.fileTitle && p.url);
    if (!cleanPairs.length) return [];

    const results = new Map();
    const uncached = [];
    for (const p of cleanPairs) {
      if (hasPersonOrPiiRiskText(p.fileTitle) || hasPersonOrPiiRiskText(p.url)) {
        results.set(p.url, false);
        continue;
      }
      if (COMMONS_FILE_SAFETY_CACHE.has(p.fileTitle)) {
        results.set(p.url, COMMONS_FILE_SAFETY_CACHE.get(p.fileTitle));
      } else {
        uncached.push(p);
      }
    }

    if (uncached.length) {
      const inflightKey = `commons-check:${uncached.map((u) => u.fileTitle).sort().join("|")}`;
      const checkPromise = INFLIGHT_QUERY_MAP.has(inflightKey)
        ? INFLIGHT_QUERY_MAP.get(inflightKey)
        : runWithApiThrottle(async () => {
            try {
              const params = new URLSearchParams({
                action: "query",
                format: "json",
                origin: "*",
                titles: uncached.map((u) => u.fileTitle).join("|"),
                prop: "categories|imageinfo",
                cllimit: "max",
                iiprop: "extmetadata|mime",
              });
              const data = await fetchJsonWithTimeout(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
              const pages = Object.values(data?.query?.pages || {});
              const normLookup = new Map();
              for (const pg of pages) {
                const k = String(pg?.title || "").replace(/\s+/g, "_");
                normLookup.set(k, pg);
              }
              const mapOut = new Map();
              for (const item of uncached) {
                const normKey = item.fileTitle.replace(/\s+/g, "_");
                const pg = normLookup.get(normKey);
                // 若無法確認 Commons 頁面或含有風險中繼資料，則採嚴格拒絕
                const safe = pg ? isCommonsPageSafeNonPersonNonPii(pg) : false;
                COMMONS_FILE_SAFETY_CACHE.set(item.fileTitle, safe);
                mapOut.set(item.fileTitle, safe);
              }
              return mapOut;
            } catch {
              return new Map();
            } finally {
              INFLIGHT_QUERY_MAP.delete(inflightKey);
            }
          });

      if (!INFLIGHT_QUERY_MAP.has(inflightKey)) {
        INFLIGHT_QUERY_MAP.set(inflightKey, checkPromise);
      }
      const checkedMap = await checkPromise;
      for (const item of uncached) {
        results.set(item.url, Boolean(checkedMap.get(item.fileTitle)));
      }
    }

    return cleanPairs.filter((p) => results.get(p.url) === true).map((p) => p.url);
  }

  // 1. 精準比對新聞圖片與所屬媒體來源（嚴格對應來源出處與外連文章網址，防止來源誤植）
  function extractRssMediaInfo(item) {
    if (!item || typeof item !== "object") return null;

    const directImage = String(
      item.image ||
      item.image_url ||
      item.thumbnail ||
      item.cover_image ||
      item.enclosure?.url ||
      item.media_content?.url ||
      (Array.isArray(item.media_thumbnails) ? item.media_thumbnails[0]?.url : "") ||
      ""
    ).trim();

    const itemImgSrc = String(item.image_source || "").trim();
    const itemImgLink = String(item.image_link || "").trim();

    // 收集所有補充來源供嚴格交叉比對 (sources, related_links, supplemental_refs)
    const subSources = [];
    if (Array.isArray(item.sources)) subSources.push(...item.sources);
    if (Array.isArray(item.related_links)) subSources.push(...item.related_links);
    if (Array.isArray(item.supplemental_refs)) subSources.push(...item.supplemental_refs);

    const resolvePubName = (entryOrStr, fallbackUrl = "", fallback = "媒體來源") =>
      typeof resolvePublisherDisplayName === "function"
        ? resolvePublisherDisplayName(entryOrStr, { fallbackUrl, fallback })
        : String((entryOrStr && typeof entryOrStr === "object" ? entryOrStr.source || entryOrStr.publisher : entryOrStr) || fallback).trim();

    if (directImage && isSafeHttpUrl && isSafeHttpUrl(directImage)) {
      if (itemImgSrc && isSafeHttpUrl(itemImgLink)) {
        return {
          imageUrl: directImage,
          publisher: resolvePubName(itemImgSrc, itemImgLink, itemImgSrc),
          articleUrl: itemImgLink,
          isPrimarySource: itemImgLink === String(item.url || item.primary?.url || ""),
        };
      }

      // 檢查 directImage 是否來自特定的補充媒體
      for (const entry of subSources) {
        if (!entry || typeof entry !== "object") continue;
        const entryImg = String(entry.image || entry.image_url || entry.thumbnail || "").trim();
        if (entryImg && entryImg === directImage) {
          const entryUrl = String(entry.url || entry.link || entry.href || "").trim();
          const entryPub = resolvePubName(entry, entryUrl, "");
          if (entryPub && isSafeHttpUrl(entryUrl)) {
            const primaryUrl = String(item.url || item.primary?.url || "").trim();
            return {
              imageUrl: directImage,
              publisher: entryPub,
              articleUrl: entryUrl,
              isPrimarySource: entryUrl === primaryUrl,
            };
          }
        }
      }

      const linkObj = getDigestLink ? getDigestLink(item) : null;
      const primaryUrl = String(linkObj?.url || item.url || "").trim();
      const primaryObj = item.primary_source || item.primary || item;
      const primaryPub = resolvePubName(primaryObj, primaryUrl, linkObj?.publisher || "原站");
      return {
        imageUrl: directImage,
        publisher: primaryPub,
        articleUrl: isSafeHttpUrl(primaryUrl) ? primaryUrl : directImage,
        isPrimarySource: true,
      };
    }

    // 若主鍵未帶圖，尋找子來源中附帶合法圖片的第一筆
    for (const entry of subSources) {
      if (!entry || typeof entry !== "object") continue;
      const u = String(entry.image || entry.image_url || entry.thumbnail || "").trim();
      if (isSafeHttpUrl && isSafeHttpUrl(u)) {
        const aUrl = String(entry.url || entry.link || entry.href || "").trim();
        const pub = resolvePubName(entry, aUrl, "媒體來源");
        return {
          imageUrl: u,
          publisher: pub,
          articleUrl: isSafeHttpUrl(aUrl) ? aUrl : u,
          isPrimarySource: false,
        };
      }
    }

    return null;
  }

  function extractRssMediaUrl(item) {
    const info = extractRssMediaInfo(item);
    return info ? info.imageUrl : "";
  }

  // 2a. 僅供已確認「人名 + 單位職務」之新聞人物檢索本人維基百科代表圖（嚴禁抓取無關人士）
  async function searchVerifiedPersonCandidates(personRef) {
    const name = String(personRef?.name || "").trim();
    if (name.length < 2) return [];
    const cacheKey = `${name}|${personRef?.unit || ""}|${personRef?.role || ""}`;
    if (WIKI_PERSON_CACHE.has(cacheKey)) return WIKI_PERSON_CACHE.get(cacheKey);

    const inflightKey = `wiki-person:${cacheKey}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = runWithApiThrottle(async () => {
      try {
        const queryWikiPerson = async (useExactTitle) => {
          const params = new URLSearchParams({
            action: "query",
            format: "json",
            origin: "*",
            redirects: "1",
            prop: "pageimages|pageterms|categories|extracts",
            piprop: "thumbnail|name",
            pithumbsize: String(THUMB_MID_PX),
            wbptterms: "description|label|alias",
            cllimit: "max",
            exintro: "1",
            explaintext: "1",
            exchars: "240",
          });
          if (useExactTitle) {
            params.set("titles", name);
          } else {
            params.set("generator", "search");
            params.set("gsrsearch", `${name} ${personRef?.unit || personRef?.role || ""}`.trim());
            params.set("gsrlimit", "5");
          }
          const data = await fetchJsonWithTimeout(`https://zh.wikipedia.org/w/api.php?${params.toString()}`);
          if (!data) return [];
          const pages = Object.values(data?.query?.pages || {}).sort(
            (a, b) => Number(a?.index || 99) - Number(b?.index || 99)
          );
          const matchedUrls = [];
          for (const p of pages) {
            if (p?.missing) continue;
            if (!wikiPageMatchesPersonName(p, name)) continue;
            if (!isPersonWikiPage(p)) continue;
            if (!matchesPersonUnitRole(personRef, p)) continue;
            const url = String(p?.thumbnail?.source || "").trim();
            const fileName = String(p?.pageimage || "").trim();
            if (
              isUsablePhotoUrl(url) &&
              !/signature|autograph|seal|flag|logo|coat|map|chart|diagram|id_card|passport|license_plate/i.test(fileName) &&
              !matchedUrls.includes(url)
            ) {
              matchedUrls.push(url);
            }
          }
          return matchedUrls;
        };

        let urls = await queryWikiPerson(true);
        if (!urls.length) {
          urls = await queryWikiPerson(false);
        }
        WIKI_PERSON_CACHE.set(cacheKey, urls);
        return urls;
      } catch {
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    });

    INFLIGHT_QUERY_MAP.set(inflightKey, promise);
    return promise;
  }

  // 2b. 嚴格非人物／無可識別個資之中文維基百科標籤檢索（自動剔除人物條目與含人物/個資圖片）
  async function searchWikipediaTagCandidates(tagText) {
    const q = String(tagText || "")
      .replace(/^#/, "")
      .trim();
    if (q.length < 2 || GENERIC_CATEGORY_SET.has(q) || RISKY_NON_PERSON_TAG_RE.test(q)) return [];
    if (WIKI_TAG_CACHE.has(q)) return WIKI_TAG_CACHE.get(q);

    const inflightKey = `wiki-nonperson:${q}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = runWithApiThrottle(async () => {
      try {
        const params = new URLSearchParams({
          action: "query",
          format: "json",
          origin: "*",
          generator: "search",
          gsrsearch: q,
          gsrlimit: "6",
          prop: "pageimages|pageterms|categories|extracts",
          piprop: "thumbnail|name",
          pithumbsize: String(THUMB_MID_PX),
          wbptterms: "description",
          cllimit: "max",
          exintro: "1",
          explaintext: "1",
          exchars: "220",
        });
        const data = await fetchJsonWithTimeout(`https://zh.wikipedia.org/w/api.php?${params.toString()}`);
        if (!data) return [];
        const pages = Object.values(data?.query?.pages || {}).sort(
          (a, b) => Number(a?.index || 99) - Number(b?.index || 99)
        );
        const normQ = normalizeTaiwanChars(q);
        const filePairs = [];
        for (const p of pages) {
          if (p?.missing) continue;
          const pTitle = normalizeTaiwanChars(String(p?.title || "").trim());
          // 非人物標籤檢索需與標籤文字具備明確語意關聯（避免搜尋一般詞彙跳出毫不相干之條目）
          if (!pTitle.includes(normQ) && !normQ.includes(pTitle)) continue;
          if (isPersonWikiPage(p)) continue;

          const thumb = p?.thumbnail;
          const url = String(thumb?.source || "").trim();
          const pageImg = String(p?.pageimage || "").trim();
          if (!isUsablePhotoUrl(url) || !pageImg) continue;
          if (hasPersonOrPiiRiskText(`${pTitle} ${pageImg} ${url}`)) continue;
          filePairs.push({ fileTitle: `File:${pageImg}`, url });
        }

        const safeUrls = await filterSafeNonPersonCommonsFiles(filePairs);
        WIKI_TAG_CACHE.set(q, safeUrls);
        return safeUrls;
      } catch {
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    });

    INFLIGHT_QUERY_MAP.set(inflightKey, promise);
    return promise;
  }

  // 2c. 向 Wikimedia Commons 搜尋開源示意圖（預設嚴格過濾所有人物、肖像、群眾與可識別個資）
  async function searchWikimediaCandidates(queryText) {
    const q = String(queryText || "").trim();
    if (!q) return [];
    if (COMMONS_LIST_CACHE.has(q)) return COMMONS_LIST_CACHE.get(q);

    const inflightKey = `commons-nonperson:${q}`;
    if (INFLIGHT_QUERY_MAP.has(inflightKey)) {
      return INFLIGHT_QUERY_MAP.get(inflightKey);
    }

    const promise = runWithApiThrottle(async () => {
      try {
        const params = new URLSearchParams({
          action: "query",
          format: "json",
          origin: "*",
          generator: "search",
          gsrnamespace: "6",
          gsrsearch: q,
          gsrlimit: "10",
          prop: "categories|imageinfo",
          cllimit: "max",
          iiprop: "url|mime|size|extmetadata",
          iiurlwidth: String(THUMB_MID_PX),
        });

        const data = await fetchJsonWithTimeout(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
        if (!data) return [];

        const pages = Object.values(data?.query?.pages || {});
        const urls = [];
        for (const p of pages) {
          const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
          const url = String(info?.thumburl || info?.url || "").trim();
          if (!isUsablePhotoUrl(url, info?.mime)) continue;
          if (!isCommonsPageSafeNonPersonNonPii(p)) continue;
          if (!urls.includes(url)) {
            urls.push(url);
          }
        }
        COMMONS_LIST_CACHE.set(q, urls);
        return urls;
      } catch {
        return [];
      } finally {
        INFLIGHT_QUERY_MAP.delete(inflightKey);
      }
    });

    INFLIGHT_QUERY_MAP.set(inflightKey, promise);
    return promise;
  }

  async function searchWikimediaIllustration(queryText, seedKey = "") {
    const list = await searchWikimediaCandidates(queryText);
    if (!list.length) return "";
    const idx = hashText(seedKey || queryText) % list.length;
    return list[idx] || list[0] || "";
  }

  function getActiveNonPersonTopicRules() {
    const coversCfg = getCoversConfig();
    if (activeTopicRulesCache.ref === coversCfg) return activeTopicRulesCache.list;

    const rawRules = Array.isArray(coversCfg?.topic_query_rules) ? coversCfg.topic_query_rules : [];
    const customRules = [];
    for (const r of rawRules) {
      if (!r || typeof r !== "object") continue;
      const re = compileConfigRegex(r.pattern, r.flags || "");
      const queries = Array.isArray(r.queries) ? r.queries.map((q) => String(q || "").trim()).filter(Boolean) : [];
      if (re && queries.length) customRules.push({ re, queries });
    }

    let merged;
    if (coversCfg?.replace_default_presets === true && Array.isArray(coversCfg?.topic_query_rules)) {
      merged = customRules;
    } else if (customRules.length) {
      merged = [...customRules, ...NON_PERSON_TOPIC_QUERY_RULES];
    } else {
      merged = NON_PERSON_TOPIC_QUERY_RULES;
    }
    activeTopicRulesCache = { ref: coversCfg, list: merged };
    return merged;
  }

  function extractSafeNonPersonTopicQueries(item, tags = []) {
    const segments = collectTextSegmentsFromItem(item).map((s) => s.text).join(" ");
    const combinedText = `${segments} ${tags.join(" ")}`;
    const queries = [];
    for (const rule of getActiveNonPersonTopicRules()) {
      if (rule.re.test(combinedText)) {
        for (const q of rule.queries) {
          if (!queries.includes(q)) queries.push(q);
        }
      }
      if (queries.length >= 3) break;
    }
    return queries;
  }

  function matchFrequentPresetUrls(item, tags = []) {
    if (!item || typeof item !== "object") return [];
    const cat = getCategory ? getCategory(item) : "";
    const title = String(item.issue_title || item.title || "").trim();
    const tagsStr = Array.isArray(tags) ? tags.join(" ") : "";
    const headText = `${title} ${tagsStr}`.trim();
    const bodyText = collectTextSegmentsFromItem(item).map((s) => s.text).join(" ");
    const combinedText = `${headText} ${cat} ${bodyText}`.trim();
    const activePresets = getActiveFrequentPresets();
    const storedMap = getCoversConfig()?.frequent_presets ? null : loadFrequentPresetsOverride();

    const hits = [];
    for (const preset of activePresets) {
      const tier = Number(preset.tier || 3);

      // Tier 2（國家＋主題細分類）：須同時符合國家與該領域分類關鍵字
      if (preset.countryRe && preset.topicRe) {
        const cHead = headText ? preset.countryRe.exec(headText) : null;
        const cMatch = cHead || (!preset.titleOnly && bodyText ? preset.countryRe.exec(bodyText) : null);
        if (!cMatch) continue;
        const tHead = headText ? preset.topicRe.exec(headText) : null;
        const tCat = !tHead && cat ? preset.topicRe.exec(cat) : null;
        const tMatch = tHead || tCat || (combinedText ? preset.topicRe.exec(combinedText) : null);
        if (!tMatch) continue;
        const basePenalty = cHead && (tHead || tCat) ? 0 : 400;
        hits.push({
          preset,
          tier,
          score: tier * 100000 + basePenalty + (tMatch.index % 5000),
        });
        continue;
      }

      if (!preset.re) continue;
      const headMatch = headText ? preset.re.exec(headText) : null;
      if (headMatch) {
        hits.push({ preset, tier, score: tier * 100000 + headMatch.index });
        continue;
      }
      if (!preset.titleOnly && bodyText) {
        const bodyMatch = preset.re.exec(bodyText);
        if (bodyMatch) {
          hits.push({ preset, tier, score: tier * 100000 + 10000 + bodyMatch.index });
        }
      }
    }

    if (!hits.length) return [];
    hits.sort((a, b) => a.score - b.score);

    const seed = String(item.fp || title || cat);
    const out = [];
    const seen = new Set();
    for (const { preset } of hits) {
      const baseUrls = (!preset._fromConfig && storedMap && Array.isArray(storedMap[preset.id]) && storedMap[preset.id].length)
        ? storedMap[preset.id]
        : preset.urls;
      const urls = baseUrls.length > 1
        ? (() => {
            const offset = hashText(`${seed}|${preset.id}`) % baseUrls.length;
            return [...baseUrls.slice(offset), ...baseUrls.slice(0, offset)];
          })()
        : baseUrls;
      for (const u of urls) {
        if (u && !seen.has(u) && !FAILED_URL_SET.has(u)) {
          seen.add(u);
          out.push(u);
        }
      }
    }
    return out;
  }

  async function gatherOpenSourcePhotoCandidates(item, cat, tags = [], seed = "") {
    const ordered = [];
    const seen = new Set();
    const pushUnique = (list) => {
      for (const u of list || []) {
        if (u && !seen.has(u) && !FAILED_URL_SET.has(u)) {
          seen.add(u);
          ordered.push(u);
        }
      }
    };

    const rawTitle = String(item?.issue_title || item?.title || "").trim();

    // 0. 優先調用本地高頻常用開源圖快取清單（代表性地標／背景含國旗建築／各國及國內分類實景），零 API 延遲
    const presetUrls = matchFrequentPresetUrls(item, tags);
    if (presetUrls.length) {
      pushUnique(presetUrls);
      pushUnique(getCuratedPool(cat, seed || rawTitle || cat));
      pushUnique(getCuratedPool("焦點", seed || rawTitle || cat));
      return ordered;
    }

    // 1. 僅當新聞內文含有「具體人名 + 單位職務」等可明確辨識之人物時，才允許抓取該名當事人經維基百科雙重核對的本人照片
    const identifiablePersons = extractIdentifiablePersons(item);
    for (const personRef of identifiablePersons.slice(0, 2)) {
      const personUrls = await searchVerifiedPersonCandidates(personRef);
      pushUnique(personUrls);
      if (ordered.length >= 2) break;
    }

    // 2. 非人物與無可識別個資之安全標籤檢索（嚴禁截取標題片段亂搜維基，避免「助理費案」誤抓無關人士）
    if (ordered.length < 2) {
      const primaryTag = String(item?.tag || tags[0] || "").trim();
      if (primaryTag && !GENERIC_CATEGORY_SET.has(primaryTag) && !RISKY_NON_PERSON_TAG_RE.test(primaryTag)) {
        const tagUrls = await searchWikipediaTagCandidates(primaryTag);
        pushUnique(tagUrls);
      }

      if (ordered.length < 2 && tags[1] && tags[1] !== primaryTag && !GENERIC_CATEGORY_SET.has(tags[1]) && !RISKY_NON_PERSON_TAG_RE.test(tags[1])) {
        const tag2Urls = await searchWikipediaTagCandidates(tags[1]);
        pushUnique(tag2Urls);
      }
    }

    // 3. 依據新聞提及之公共機構／設施／科技主題，檢索 Wikimedia Commons 嚴格過濾後的非人物、無個資照片
    if (ordered.length < 2) {
      const topicQueries = extractSafeNonPersonTopicQueries(item, tags);
      for (const tq of topicQueries) {
        const commonsUrls = await searchWikimediaCandidates(tq);
        if (commonsUrls.length) {
          const offset = hashText(seed || rawTitle || tq) % commonsUrls.length;
          const rotated = [...commonsUrls.slice(offset), ...commonsUrls.slice(0, offset)];
          pushUnique(rotated);
          if (ordered.length >= 2) break;
        }
      }
    }

    // 4. 分類 Wikimedia Commons 非人物開源建築與景觀搜尋
    if (ordered.length < 2) {
      const activeCatQueries = getActiveCategoryQueries();
      const queries = activeCatQueries[cat] || activeCatQueries["焦點"] || CATEGORY_QUERY_MAP["焦點"];
      const queryList = Array.isArray(queries) ? queries : [queries];
      for (const q of queryList) {
        const commonsUrls = await searchWikimediaCandidates(q);
        if (commonsUrls.length) {
          const offset = hashText(seed || rawTitle || cat) % commonsUrls.length;
          const rotated = [...commonsUrls.slice(offset), ...commonsUrls.slice(0, offset)];
          pushUnique(rotated);
          break;
        }
      }
    }

    // 5. 始終置入已驗證為非人物且無可識別個資之高品質開源 Wikimedia 建築／交通／科技圖庫
    pushUnique(getCuratedPool(cat, seed || rawTitle || cat));
    pushUnique(getCuratedPool("焦點", seed || rawTitle || cat));

    return ordered;
  }

  // 取得完整開源候選圖陣列（含嚴格核對人物、Wikimedia Commons 非人物與內建已驗證開源圖庫）
  async function resolveCoverPhotoCandidates(item, fp = "") {
    if (!item) return [];
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `open-source-candidates-v2:${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_CANDIDATES_CACHE.has(cacheKey)) {
      const cached = COVER_CANDIDATES_CACHE.get(cacheKey) || [];
      const usable = cached.filter((u) => u && !FAILED_URL_SET.has(u));
      if (usable.length) return usable;
    }

    const candidates = await gatherOpenSourcePhotoCandidates(item, cat, tags, seed);
    if (candidates.length) {
      COVER_CANDIDATES_CACHE.set(cacheKey, candidates);
      schedulePersistCandidates();
      return candidates;
    }

    return getCuratedPool(cat, seed);
  }

  // 直接取得高品質開源圖 URL（專屬維基百科／維基共享資源開源示意圖方案，不取用新聞來源圖）
  async function resolveCoverPhotoUrl(item, fp = "") {
    if (!item) return "";
    const cat = getCategory ? getCategory(item) : "焦點";
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const seed = fp || title;
    const cacheKey = `open-source-photo-v2:${seed}|${cat}|${title.slice(0, 32)}`;

    if (COVER_RESULT_CACHE.has(cacheKey)) {
      const cached = COVER_RESULT_CACHE.get(cacheKey);
      if (cached && !FAILED_URL_SET.has(cached)) {
        return cached;
      }
    }

    const candidates = await resolveCoverPhotoCandidates(item, fp);
    for (const url of candidates) {
      if (url && !FAILED_URL_SET.has(url)) {
        COVER_RESULT_CACHE.set(cacheKey, url);
        return url;
      }
    }

    const fallback = getCuratedPhotoUrl(cat, seed);
    if (fallback) {
      COVER_RESULT_CACHE.set(cacheKey, fallback);
      return fallback;
    }

    return "";
  }

  // 僅執行搜尋與候選網址預備（存入記憶體與 sessionStorage，不下載圖片檔案）
  async function prepareCoverCandidates(item, fp = "") {
    try {
      return await resolveCoverPhotoCandidates(item, fp);
    } catch {
      return [];
    }
  }

  let frequentCacheWarmed = false;

  // 閒置時將高頻常用圖之 330px 壓縮版預先存入本地 Cache Storage / 記憶體，相關新聞可即時命中
  async function warmFrequentCoverCache() {
    if (frequentCacheWarmed || isLowBandwidthMode()) return;
    frequentCacheWarmed = true;
    const activePresets = getActiveFrequentPresets();
    syncFrequentPresetsStorage(activePresets);

    const targetUrls = [];
    const seen = new Set();
    for (const preset of activePresets) {
      if (Number(preset.tier || 3) > 3) continue;
      const primary = preset.urls[0];
      if (!primary) continue;
      const lowUrl = toWikimediaThumbWidth(primary, THUMB_LOW_PX);
      if (lowUrl && !seen.has(lowUrl) && !FAILED_URL_SET.has(lowUrl)) {
        seen.add(lowUrl);
        targetUrls.push(lowUrl);
      }
      if (targetUrls.length >= 16) break;
    }

    let mediaCache = null;
    try {
      if (typeof caches !== "undefined") {
        mediaCache = await caches.open(COVER_CACHE_STORAGE_NAME);
      }
    } catch {}

    for (const url of targetUrls) {
      if (LOADED_IMG_SET.has(url)) continue;
      try {
        if (mediaCache) {
          const hit = await mediaCache.match(url);
          if (hit && hit.ok) {
            LOADED_IMG_SET.add(url);
            continue;
          }
          const res = await fetch(url, { mode: "cors", credentials: "omit" });
          if (res && res.ok) {
            await mediaCache.put(url, res.clone()).catch(() => {});
            LOADED_IMG_SET.add(url);
          }
        } else {
          await preloadImageUrl(url, { priority: "low" });
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 90));
    }
  }

  // 於點開介面前先預載壓縮／低畫質版本開源圖，降低頻寬並讓開頁即刻顯示
  async function preloadCoverForItem(item, fp = "", { priority = "low", isHero = false } = {}) {
    if (!item) return false;
    try {
      const candidates = await resolveCoverPhotoCandidates(item, fp);
      if (!Array.isArray(candidates) || !candidates.length) return false;
      for (const rawUrl of candidates.slice(0, 2)) {
        const { lowUrl } = buildProgressiveUrlsForCandidate(rawUrl, { isHero });
        const target = lowUrl || rawUrl;
        if (!target || FAILED_URL_SET.has(target)) continue;
        const ok = await preloadImageUrl(target, { priority });
        if (ok) return true;
      }
    } catch {}
    return false;
  }

  // 兩階段漸進套圖：優先載入壓縮低畫質版本（已預載則零延遲呈現），再於閒置時升級畫質
  function applyPhotoToCover(gradCard, photoUrlOrCandidates, fallbackUrl = "", options = {}) {
    if (!gradCard || !photoUrlOrCandidates) return;
    const bgImg = gradCard.querySelector("img[data-cover-bg-fp]");
    if (!bgImg) return;

    const rawList = Array.isArray(photoUrlOrCandidates) ? [...photoUrlOrCandidates] : [photoUrlOrCandidates];
    if (fallbackUrl) rawList.push(fallbackUrl);

    const queue = [];
    const seen = new Set();
    for (const u of rawList) {
      const clean = String(u || "").trim();
      if (clean && !seen.has(clean) && !FAILED_URL_SET.has(clean)) {
        seen.add(clean);
        queue.push(clean);
      }
    }
    if (!queue.length) return;

    const isHero = Boolean(options?.isHero);
    const badge = gradCard.querySelector(".story-gradient-badge");
    const seq = String((Number(gradCard.dataset.coverApplySeq || 0) || 0) + 1);
    gradCard.dataset.coverApplySeq = seq;
    bgImg.decoding = "async";

    const showUrl = (targetUrl, onFail) => {
      if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
      const reveal = () => {
        if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
        bgImg.hidden = false;
        gradCard.classList.add("has-bg-photo");
        if (badge) badge.hidden = false;
      };
      bgImg.onload = reveal;
      bgImg.onerror = () => {
        FAILED_URL_SET.add(targetUrl);
        if (typeof onFail === "function") onFail();
      };
      if (bgImg.src !== targetUrl) {
        bgImg.src = targetUrl;
      }
      if (bgImg.complete && bgImg.naturalWidth > 1) {
        reveal();
      }
    };

    const scheduleHighUpgrade = (highUrl) => {
      if (!highUrl || isLowBandwidthMode() || FAILED_URL_SET.has(highUrl)) return;
      const runUpgrade = () => {
        if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
        preloadImageUrl(highUrl, { priority: "low" }).then((ok) => {
          if (!ok || gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
          bgImg.onload = () => {
            if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
            bgImg.hidden = false;
            gradCard.classList.add("has-bg-photo");
          };
          bgImg.src = highUrl;
        });
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(runUpgrade, { timeout: 1400 });
      } else {
        setTimeout(runUpgrade, 280);
      }
    };

    const tryNext = async (idx) => {
      if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
      if (idx >= queue.length) {
        bgImg.hidden = true;
        gradCard.classList.remove("has-bg-photo");
        if (badge) badge.hidden = true;
        return;
      }

      const candidateUrl = queue[idx];
      const cardWidth = gradCard.clientWidth || 0;
      const { lowUrl, highUrl } = buildProgressiveUrlsForCandidate(candidateUrl, { isHero, cardWidth });

      // 若高清或低畫質已於點開前完成預載，直接呈現不等待 probe
      if (highUrl && LOADED_IMG_SET.has(highUrl)) {
        showUrl(highUrl, () => tryNext(idx + 1));
        return;
      }
      if (lowUrl && LOADED_IMG_SET.has(lowUrl)) {
        showUrl(lowUrl, () => tryNext(idx + 1));
        scheduleHighUpgrade(highUrl);
        return;
      }
      if (LOADED_IMG_SET.has(candidateUrl)) {
        showUrl(candidateUrl, () => tryNext(idx + 1));
        scheduleHighUpgrade(highUrl);
        return;
      }

      const primaryUrl = lowUrl || candidateUrl;
      const ok = await preloadImageUrl(primaryUrl, { priority: isHero ? "high" : "low" });
      if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
      if (ok) {
        showUrl(primaryUrl, () => tryNext(idx + 1));
        scheduleHighUpgrade(highUrl);
        return;
      }

      // 若 330px 縮圖失敗但原始候選圖網址不同，嘗試原始候選圖
      if (primaryUrl !== candidateUrl && !FAILED_URL_SET.has(candidateUrl)) {
        const fallbackOk = await preloadImageUrl(candidateUrl, { priority: isHero ? "high" : "low" });
        if (gradCard.dataset.coverApplySeq !== seq || !gradCard.isConnected) return;
        if (fallbackOk) {
          showUrl(candidateUrl, () => tryNext(idx + 1));
          return;
        }
      }

      tryNext(idx + 1);
    };

    tryNext(0);
  }

  // 相容舊介面呼叫
  async function generateCoverResult(item, fp = "") {
    const photoUrl = await resolveCoverPhotoUrl(item, fp);
    return {
      dataUrl: "",
      photoUrl,
      hasPhoto: Boolean(photoUrl),
      isGradientFallback: !photoUrl,
    };
  }

  async function generateCoverDataUrl(item, fp = "") {
    return "";
  }

  // 4. 漸層底色字卡 HTML（漸變狀態下預設隱藏「示意圖」，圖片成功載入後才渲染出「示意圖」）
  function renderGradientCoverCardHtml(item, fp = "", badgePrefix = "字卡", extraMetaHtml = "", options = null) {
    const cat = getCategory ? getCategory(item) : "焦點";
    const tags = getTags ? getTags(item) : [];
    const title = String(item?.issue_title || item?.title || "新聞摘要").trim();
    const [c1, c2, c3] = getCategoryGradient(cat);
    const primaryTag = tags[0] || cat;
    const rawHeadingTag = String(options?.headingTag || "").toLowerCase();
    const headingTag = /^(h[1-4]|div)$/.test(rawHeadingTag) ? rawHeadingTag : "div";
    const itempropAttr = options?.itemprop ? ` itemprop="${escapeHtml(String(options.itemprop))}"` : "";

    return `
      <div class="story-gradient-cover" data-gradient-cover-fp="${escapeHtml(fp)}" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};">
        <img class="story-cover-bg-img" data-cover-bg-fp="${escapeHtml(fp)}" alt="${escapeHtml(title)}" decoding="async" referrerpolicy="no-referrer" hidden />
        <div class="story-gradient-cover-head">
          <div class="story-gradient-head-left">
            <span class="story-gradient-badge" hidden>示意圖</span>
            <span class="story-gradient-tag">${escapeHtml(badgePrefix ? `${badgePrefix} · ${primaryTag}` : primaryTag)}</span>
          </div>
          <div class="story-gradient-head-right">
            ${extraMetaHtml}
          </div>
        </div>
        <${headingTag} class="story-gradient-cover-title"${itempropAttr}>${escapeHtml(title)}</${headingTag}>
      </div>
    `;
  }

  function renderCoverSlotHtml(item, fp = "", badgePrefix = "示意", extraMetaHtml = "", options = null) {
    return `
      <div class="story-cover-slot" data-cover-slot-fp="${escapeHtml(fp)}">
        ${renderGradientCoverCardHtml(item, fp, badgePrefix, extraMetaHtml, options)}
      </div>
    `;
  }

  // 5. 渲染「連結導外」區的新聞關聯圖（直接導外不存檔；圖片整合取代外連按鈕，精準對應圖片發布媒體）
  function renderExternalRelatedMediaHtml(item) {
    const mediaInfo = extractRssMediaInfo(item);
    if (!mediaInfo || !mediaInfo.imageUrl || !isSafeHttpUrl || !isSafeHttpUrl(mediaInfo.imageUrl)) return "";

    const imgUrl = mediaInfo.imageUrl;
    const href = mediaInfo.articleUrl;
    const publisher = mediaInfo.publisher || "原站";
    const title = String(item?.title || "查看新聞原圖與報導").trim();
    const cat = getCategory ? getCategory(item) : "焦點";
    const [c1, c2, c3] = getCategoryGradient(cat);

    return `
      <a class="rss-external-media-card" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" data-external-media-card title="前往${escapeHtml(publisher)}檢視報導">
        <img class="rss-external-media-img" src="${escapeHtml(imgUrl)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-external-media-img />
        <div class="rss-external-fallback-card" style="--cover-c1:${c1};--cover-c2:${c2};--cover-c3:${c3};" hidden>
          <div class="story-gradient-cover-head">
            <span class="story-gradient-badge">${escapeHtml(cat)}・${escapeHtml(publisher)}</span>
            <span class="story-gradient-tag">原圖外連備援</span>
          </div>
          <div class="rss-external-fallback-title">${escapeHtml(title)}</div>
        </div>
        <span class="rss-external-media-caption">新聞關聯圖（${escapeHtml(publisher)}）· 前往原站檢視全文 ↗</span>
      </a>
    `;
  }

  window.TonerApp = Object.assign(window.TonerApp || {}, {
    extractRssMediaInfo,
    extractRssMediaUrl,
    extractIdentifiablePersons,
    searchVerifiedPersonCandidates,
    searchWikipediaTagCandidates,
    searchWikimediaCandidates,
    searchWikimediaIllustration,
    resolveCoverPhotoCandidates,
    resolveCoverPhotoUrl,
    prepareCoverCandidates,
    warmFrequentCoverCache,
    matchFrequentPresetUrls,
    preloadCoverForItem,
    preloadImageUrl,
    toWikimediaThumbWidth,
    applyPhotoToCover,
    generateCoverResult,
    generateCoverDataUrl,
    renderGradientCoverCardHtml,
    renderCoverSlotHtml,
    renderExternalRelatedMediaHtml,
  });
})();