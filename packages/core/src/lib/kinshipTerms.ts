// Term tables
export interface TermEntry {
  term: string
  description: string
}

// Patrilineal direct line terms (父系直系)
export const DIRECT_ELDER_PATRI: Record<string, TermEntry> = {
  male_1: { term: '爸爸', description: '父亲' },
  female_1: { term: '妈妈', description: '母亲' },
  male_2: { term: '爷爷', description: '祖父' },
  female_2: { term: '奶奶', description: '祖母' },
  male_3: { term: '曾祖父', description: '曾祖父' },
  female_3: { term: '曾祖母', description: '曾祖母' },
  male_4: { term: '高祖父', description: '高祖父' },
  female_4: { term: '高祖母', description: '高祖母' },
  male_5: { term: '天祖父', description: '天祖父' },
  female_5: { term: '天祖母', description: '天祖母' },
  male_6: { term: '烈祖父', description: '烈祖父' },
  female_6: { term: '烈祖母', description: '烈祖母' },
  male_7: { term: '太祖父', description: '太祖父' },
  female_7: { term: '太祖母', description: '太祖母' },
  male_8: { term: '远祖父', description: '远祖父' },
  female_8: { term: '远祖母', description: '远祖母' },
  male_9: { term: '鼻祖父', description: '鼻祖父' },
  female_9: { term: '鼻祖母', description: '鼻祖母' },
}

// Matrilineal direct line terms (母系直系)
export const DIRECT_ELDER_MATRI: Record<string, TermEntry> = {
  male_1: { term: '爸爸', description: '父亲' },
  female_1: { term: '妈妈', description: '母亲' },
  male_2: { term: '外公', description: '外祖父' },
  female_2: { term: '外婆', description: '外祖母' },
  male_3: { term: '外曾祖父', description: '外曾祖父' },
  female_3: { term: '外曾祖母', description: '外曾祖母' },
  male_4: { term: '外高祖父', description: '外高祖父' },
  female_4: { term: '外高祖母', description: '外高祖母' },
  male_5: { term: '外天祖父', description: '外天祖父' },
  female_5: { term: '外天祖母', description: '外天祖母' },
  male_6: { term: '外烈祖父', description: '外烈祖父' },
  female_6: { term: '外烈祖母', description: '外烈祖母' },
  male_7: { term: '外太祖父', description: '外太祖父' },
  female_7: { term: '外太祖母', description: '外太祖母' },
  male_8: { term: '外远祖父', description: '外远祖父' },
  female_8: { term: '外远祖母', description: '外远祖母' },
  male_9: { term: '外鼻祖父', description: '外鼻祖父' },
  female_9: { term: '外鼻祖母', description: '外鼻祖母' },
}

// Patrilineal direct line younger terms (父系直系晚辈)
export const DIRECT_YOUNGER_PATRI: Record<string, TermEntry> = {
  male_1: { term: '儿子', description: '儿子' },
  female_1: { term: '女儿', description: '女儿' },
  male_2: { term: '孙子', description: '孙子' },
  female_2: { term: '孙女', description: '孙女' },
  male_3: { term: '曾孙', description: '曾孙' },
  female_3: { term: '曾孙女', description: '曾孙女' },
  male_4: { term: '玄孙', description: '玄孙' },
  female_4: { term: '玄孙女', description: '玄孙女' },
  male_5: { term: '来孙', description: '来孙' },
  female_5: { term: '来孙女', description: '来孙女' },
  male_6: { term: '晜孙', description: '晜孙' },
  female_6: { term: '晜孙女', description: '晜孙女' },
  male_7: { term: '仍孙', description: '仍孙' },
  female_7: { term: '仍孙女', description: '仍孙女' },
  male_8: { term: '云孙', description: '云孙' },
  female_8: { term: '云孙女', description: '云孙女' },
  male_9: { term: '耳孙', description: '耳孙' },
  female_9: { term: '耳孙女', description: '耳孙女' },
}

// Matrilineal direct line younger terms (母系直系晚辈)
export const DIRECT_YOUNGER_MATRI: Record<string, TermEntry> = {
  male_1: { term: '儿子', description: '儿子' },
  female_1: { term: '女儿', description: '女儿' },
  male_2: { term: '外孙', description: '外孙' },
  female_2: { term: '外孙女', description: '外孙女' },
  male_3: { term: '外曾孙', description: '外曾孙' },
  female_3: { term: '外曾孙女', description: '外曾孙女' },
  male_4: { term: '外玄孙', description: '外玄孙' },
  female_4: { term: '外玄孙女', description: '外玄孙女' },
  male_5: { term: '外来孙', description: '外来孙' },
  female_5: { term: '外来孙女', description: '外来孙女' },
  male_6: { term: '外晜孙', description: '外晜孙' },
  female_6: { term: '外晜孙女', description: '外晜孙女' },
  male_7: { term: '外仍孙', description: '外仍孙' },
  female_7: { term: '外仍孙女', description: '外仍孙女' },
  male_8: { term: '外云孙', description: '外云孙' },
  female_8: { term: '外云孙女', description: '外云孙女' },
  male_9: { term: '外耳孙', description: '外耳孙' },
  female_9: { term: '外耳孙女', description: '外耳孙女' },
}

export const SIBLING: Record<string, TermEntry> = {
  male_older: { term: '哥哥', description: '亲哥哥' },
  male_younger: { term: '弟弟', description: '亲弟弟' },
  male_unknown: { term: '兄弟', description: '亲兄弟' },
  female_older: { term: '姐姐', description: '亲姐姐' },
  female_younger: { term: '妹妹', description: '亲妹妹' },
  female_unknown: { term: '姐妹', description: '亲姐妹' },
}

export const TANG_COUSIN: Record<string, TermEntry> = {
  male_older: { term: '堂哥', description: '堂哥（父亲的兄弟的儿子，较年长）' },
  male_younger: { term: '堂弟', description: '堂弟（父亲的兄弟的儿子，较年轻）' },
  female_older: { term: '堂姐', description: '堂姐（父亲的兄弟的女儿，较年长）' },
  female_younger: { term: '堂妹', description: '堂妹（父亲的兄弟的女儿，较年轻）' },
  male_unknown: { term: '堂兄弟', description: '堂兄弟' },
  female_unknown: { term: '堂姐妹', description: '堂姐妹' },
}

export const BIAO_COUSIN: Record<string, TermEntry> = {
  male_older: { term: '表哥', description: '表哥（表亲，较年长）' },
  male_younger: { term: '表弟', description: '表弟（表亲，较年轻）' },
  female_older: { term: '表姐', description: '表姐（表亲，较年长）' },
  female_younger: { term: '表妹', description: '表妹（表亲，较年轻）' },
  male_unknown: { term: '表兄弟', description: '表兄弟' },
  female_unknown: { term: '表姐妹', description: '表姐妹' },
}

export const PATERNAL_ELDER_1: Record<string, TermEntry> = {
  male: { term: '伯叔', description: '父亲的兄弟' },
  female: { term: '姑姑', description: '父亲的姐妹' },
}

export const MATERNAL_ELDER_1: Record<string, TermEntry> = {
  male: { term: '舅舅', description: '母亲的兄弟' },
  female: { term: '姨妈', description: '母亲的姐妹' },
}

export const YOUNGER_1: Record<string, TermEntry> = {
  male_patrilineal: { term: '侄子', description: '兄弟的儿子' },
  female_patrilineal: { term: '侄女', description: '兄弟的女儿' },
  male_matrilineal: { term: '外甥', description: '姐妹的儿子' },
  female_matrilineal: { term: '外甥女', description: '姐妹的女儿' },
}

// 堂亲晚辈（堂兄弟的孩子）
export const YOUNGER_1_TANG: Record<string, TermEntry> = {
  male: { term: '堂侄', description: '堂兄弟的儿子' },
  female: { term: '堂侄女', description: '堂兄弟的女儿' },
}

// 表亲晚辈（表兄弟的孩子）
export const YOUNGER_1_BIAO: Record<string, TermEntry> = {
  male: { term: '表侄', description: '表兄弟的儿子' },
  female: { term: '表侄女', description: '表兄弟的女儿' },
}

export const ELDER_2: Record<string, TermEntry> = {
  paternal_male: { term: '伯祖父', description: '祖父的兄弟' },
  paternal_female: { term: '姑奶奶', description: '祖父的姐妹' },
  maternal_male: { term: '舅公', description: '外婆的兄弟' },
  maternal_female: { term: '姨奶奶', description: '外婆的姐妹' },
}

// 堂亲长辈（爷爷兄弟的儿子 = 堂伯/堂叔；爷爷兄弟的女儿 = 堂姑）
export const ELDER_1_TANG: Record<string, TermEntry> = {
  male: { term: '堂伯叔', description: '父亲的堂兄弟' },
  female: { term: '堂姑', description: '父亲的堂姐妹' },
}

// 表亲长辈（外婆兄弟姐妹的子女 = 表舅/表姨）
export const ELDER_1_BIAO: Record<string, TermEntry> = {
  male: { term: '表舅', description: '母亲的表兄弟' },
  female: { term: '表姨', description: '母亲的表姐妹' },
}
