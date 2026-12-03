export const awardSheets = [
  {
    "table": "studentAwards",
    "name": "2026-2027 獲獎記錄表 2026-2027 Award",
    "columns": [
      {
        "key": "id",
        "header": "序號"
      },
      {
        "key": "cardNumber",
        "header": "學生證編號(8位，202_ _ _ _ _)\nStudent Card No. (8-digit, 202_ _ _ _ _)"
      },
      {
        "key": "className",
        "header": "班級\nClass"
      },
      {
        "key": "chineseName",
        "header": "學生中文全名（繁體）\nStudent Full Name in Traditional Chinese"
      },
      {
        "key": "englishName",
        "header": "學生英文全名（按身份證或護照）\nStudent Full Name in English (as shown on the ID / passport)"
      },
      {
        "key": "teacher",
        "header": "指導老師\nTeacher-in-Charge"
      },
      {
        "key": "competition",
        "header": "活動／比賽名稱\nEvent / Competition Name"
      },
      {
        "key": "award",
        "header": "獲得獎項或名次（請根據官方證書填寫）\nName of Award / Official Ranking (Please fill out according to the official certificate)"
      },
      {
        "key": "organiser",
        "header": "舉辦機構\nOrganiser"
      },
      {
        "key": "resultDate",
        "header": "比賽／結果公布日期\nCompetition / Result Announcement Date "
      },
      {
        "key": "certificate",
        "header": "得獎證書或活動照片\nAward Certificate / Event Photo"
      },
      {
        "key": "remarks",
        "header": "留言／備註\nRemarks"
      }
    ]
  },
  {
    "table": "schoolTrophies",
    "name": "學校獲得的獎杯",
    "columns": [
      {
        "key": "id",
        "header": "序號"
      },
      {
        "key": "trophy",
        "header": "獎杯名稱"
      },
      {
        "key": "ranking",
        "header": "獲得名次"
      },
      {
        "key": "awardDate",
        "header": "時間"
      },
      {
        "key": "photo",
        "header": "獎杯照片"
      },
      {
        "key": "location",
        "header": "現在存放位置"
      }
    ]
  }
] as const
