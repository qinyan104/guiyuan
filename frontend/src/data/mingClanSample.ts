import type { Gender, Person, PublicationData } from '../types/family'
import { samplePublication } from './sampleFamily'

type ClanMember = {
  name: string
  gender?: Gender
  fatherId?: string
  fatherName?: string
  motherId?: string
  note: string
  highlightRole?: Person['highlightRole']
}

const fathers = {
  taizu: 'p1',
  xingzong: 'p3',
  chengzu: 'p4',
  renzong: 'p10',
  xuanzong: 'p17',
  yingzong: 'p21',
  jingdi: 'p22',
  xianzong: 'p23',
  xiaozong: 'p24',
  ruizong: 'p25',
  shizong: 'p27',
  muzong: 'p28',
  shenzong: 'p29',
  guangzong: 'p30',
  xizong: 'p31',
  zhuanglie: 'p32',
  zhang: 'p16',
} as const

// 《明史》卷116—120诸王传、卷121公主传所载明代皇子、公主、宗王及主要藩王世系。
// 只加入可确认的父系关系；母系仅在已有确证时挂接，年份未详者留空。
const clanMembers: ClanMember[] = [
  // 兴宗诸子、女（卷118）
  { name: '朱允熞', fatherId: fathers.xingzong, note: '衡王·兴宗子' },
  { name: '朱允熙', fatherId: fathers.xingzong, note: '徐王·兴宗子' },
  { name: '宜伦郡主', gender: 'female', fatherId: fathers.xingzong, note: '兴宗女，下嫁于礼' },
  { name: '南平郡主', gender: 'female', fatherId: fathers.xingzong, note: '兴宗女，未下嫁，追册' },

  // 成祖诸子、女
  { name: '朱高爔', fatherId: fathers.chengzu, note: '成祖第四子，生母未详' },
  { name: '永平公主', gender: 'female', fatherId: fathers.chengzu, note: '明成祖女' },
  { name: '安成公主', gender: 'female', fatherId: fathers.chengzu, note: '明成祖女' },
  { name: '常宁公主', gender: 'female', fatherId: fathers.chengzu, note: '明成祖女' },

  // 仁宗诸子（卷119）、诸女
  { name: '朱瞻峻', fatherId: fathers.renzong, note: '郑王，仁宗第二子，母李贤妃' },
  { name: '朱瞻垠', fatherId: fathers.renzong, note: '蕲王，仁宗子，母李贤妃' },
  { name: '朱瞻墡', fatherId: fathers.renzong, motherId: fathers.zhang, note: '襄王，仁宗子，母张皇后' },
  { name: '朱瞻堈', fatherId: fathers.renzong, note: '荆王，仁宗子，母张顺妃' },
  { name: '朱瞻墺', fatherId: fathers.renzong, note: '淮王，仁宗子，母李贤妃' },
  { name: '朱瞻垲', fatherId: fathers.renzong, note: '滕王，仁宗子，母郭贵妃' },
  { name: '朱瞻垍', fatherId: fathers.renzong, note: '梁王，仁宗子，母郭贵妃' },
  { name: '朱瞻埏', fatherId: fathers.renzong, note: '卫王，仁宗子，母郭贵妃' },
  { name: '嘉兴公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗女，母张皇后' },
  { name: '庆都公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗女' },
  { name: '清河公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗女' },
  { name: '真定公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗女，母李贤妃' },
  { name: '德安公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗女，早薨追封' },
  { name: '延平公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗第五女，早世' },
  { name: '德庆公主', gender: 'female', fatherId: fathers.renzong, note: '明仁宗第六女，早世' },

  // 宣宗诸女
  { name: '顺德公主', gender: 'female', fatherId: fathers.xuanzong, note: '明宣宗女' },
  { name: '常德公主', gender: 'female', fatherId: fathers.xuanzong, note: '明宣宗女，母胡皇后' },

  // 英宗诸子、女（卷119、卷121）
  { name: '朱见淳', fatherId: fathers.yingzong, note: '许王·明英宗子' },
  { name: '朱见澍', fatherId: fathers.yingzong, note: '秀王·明英宗子' },
  { name: '朱见泽', fatherId: fathers.yingzong, note: '崇王·明英宗子' },
  { name: '朱见浚', fatherId: fathers.yingzong, note: '吉王·明英宗子' },
  { name: '朱见治', fatherId: fathers.yingzong, note: '忻王·明英宗子' },
  { name: '朱见沛', fatherId: fathers.yingzong, note: '徽王·明英宗子' },
  { name: '重庆公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女，与宪宗同母' },
  { name: '嘉善公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女，母王惠妃' },
  { name: '淳安公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },
  { name: '崇德公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },
  { name: '广德公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },
  { name: '宜兴公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },
  { name: '隆庆公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },
  { name: '嘉祥公主', gender: 'female', fatherId: fathers.yingzong, note: '明英宗女' },

  // 景帝女
  { name: '固安公主', gender: 'female', fatherId: fathers.jingdi, note: '明代宗女，英宗复辟后降称郡主' },

  // 宪宗诸子（卷119）、诸女
  { name: '朱祐极', fatherId: fathers.xianzong, note: '悼恭太子·明宪宗子', highlightRole: 'heir' },
  { name: '朱祐棆', fatherId: fathers.xianzong, note: '岐王·明宪宗子' },
  { name: '朱祐槟', fatherId: fathers.xianzong, note: '益王·明宪宗子' },
  { name: '朱祐楎', fatherId: fathers.xianzong, note: '衡王·明宪宗子' },
  { name: '朱祐橒', fatherId: fathers.xianzong, note: '雍王·明宪宗子' },
  { name: '朱祐榰', fatherId: fathers.xianzong, note: '寿王·明宪宗子' },
  { name: '朱祐梈', fatherId: fathers.xianzong, note: '汝王·明宪宗子' },
  { name: '朱祐蕣', fatherId: fathers.xianzong, note: '泾王·明宪宗子' },
  { name: '朱祐枢', fatherId: fathers.xianzong, note: '荣王·明宪宗子' },
  { name: '朱祐楷', fatherId: fathers.xianzong, note: '申王·明宪宗子' },
  { name: '仁和公主', gender: 'female', fatherId: fathers.xianzong, note: '明宪宗女' },
  { name: '永康公主', gender: 'female', fatherId: fathers.xianzong, note: '明宪宗女' },
  { name: '德清公主', gender: 'female', fatherId: fathers.xianzong, note: '明宪宗女' },
  { name: '长泰公主', gender: 'female', fatherId: fathers.xianzong, note: '明宪宗女' },
  { name: '仙游公主', gender: 'female', fatherId: fathers.xianzong, note: '明宪宗女' },

  // 孝宗诸子、女
  { name: '朱厚炜', fatherId: fathers.xiaozong, note: '蔚王·明孝宗子' },
  { name: '太康公主', gender: 'female', fatherId: fathers.xiaozong, note: '明孝宗女，未下嫁而薨' },
  { name: '永福公主', gender: 'female', fatherId: fathers.xiaozong, note: '明孝宗女' },
  { name: '永淳公主', gender: 'female', fatherId: fathers.xiaozong, note: '明孝宗女' },

  // 睿宗诸女
  { name: '长宁公主', gender: 'female', fatherId: fathers.ruizong, note: '明睿宗女，早薨追册' },
  { name: '善化公主', gender: 'female', fatherId: fathers.ruizong, note: '明睿宗女，早薨追册' },

  // 世宗诸子（卷149）、诸女
  {
    name: '朱载基',
    fatherId: fathers.shizong,
    note: '哀冲太子·明世宗长子，母阎贵妃，生二月而殇',
    highlightRole: 'heir',
  },
  { name: '朱载玺', fatherId: fathers.shizong, note: '颍王·明世宗子，母江肃妃' },
  { name: '朱载㙺', fatherId: fathers.shizong, note: '蓟王·明世宗子，母陈雍妃' },
  { name: '朱载堀', fatherId: fathers.shizong, note: '均王·明世宗子，母赵荣妃' },
  { name: '常安公主', gender: 'female', fatherId: fathers.shizong, note: '明世宗女，早薨追册' },
  { name: '思柔公主', gender: 'female', fatherId: fathers.shizong, note: '明世宗女，早薨追册' },
  { name: '宁安公主', gender: 'female', fatherId: fathers.shizong, note: '明世宗女' },
  { name: '归善公主', gender: 'female', fatherId: fathers.shizong, note: '明世宗女，早薨追册' },
  { name: '世宗嘉善公主', gender: 'female', fatherId: fathers.shizong, note: '明世宗女（与明英宗嘉善公主同名异人）' },

  // 穆宗诸子、诸女
  { name: '朱翊𬬩', fatherId: fathers.muzong, note: '宪怀太子·明穆宗子', highlightRole: 'heir' },
  { name: '朱翊铃', fatherId: fathers.muzong, note: '靖王·明穆宗子' },
  { name: '蓬莱公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女，早薨追册' },
  { name: '太和公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女，早薨追册' },
  { name: '寿阳公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女' },
  { name: '永宁公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女' },
  { name: '瑞安公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女，神宗同母妹' },
  { name: '延庆公主', gender: 'female', fatherId: fathers.muzong, note: '明穆宗女' },

  // 神宗诸子、诸女
  { name: '朱常溆', fatherId: fathers.shenzong, note: '邠王·明神宗子' },
  { name: '朱常治', fatherId: fathers.shenzong, note: '沅王·明神宗子' },
  { name: '朱常润', fatherId: fathers.shenzong, note: '惠王·明神宗子' },
  { name: '荣昌公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女' },
  { name: '寿宁公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女' },
  { name: '静乐公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '云和公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '云梦公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '灵邱公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '仙居公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '泰顺公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '香山公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },
  { name: '天台公主', gender: 'female', fatherId: fathers.shenzong, note: '明神宗女，早世追册' },

  // 光宗诸子、诸女
  { name: '朱由㰒', fatherId: fathers.guangzong, note: '简王·明光宗子' },
  { name: '朱由楫', fatherId: fathers.guangzong, note: '齐王·明光宗子' },
  { name: '朱由模', fatherId: fathers.guangzong, note: '怀王·明光宗子' },
  { name: '朱由栩', fatherId: fathers.guangzong, note: '湘王·明光宗子' },
  { name: '朱由橏', fatherId: fathers.guangzong, note: '惠王·明光宗子' },
  { name: '怀淑公主', gender: 'female', fatherId: fathers.guangzong, note: '明光宗女，七岁而薨，追册' },
  { name: '宁德公主', gender: 'female', fatherId: fathers.guangzong, note: '明光宗女' },
  { name: '遂平公主', gender: 'female', fatherId: fathers.guangzong, note: '明光宗女' },
  { name: '乐安公主', gender: 'female', fatherId: fathers.guangzong, note: '明光宗女' },

  // 熹宗诸子
  { name: '朱慈然', fatherId: fathers.xizong, note: '怀冲太子·明熹宗子', highlightRole: 'heir' },
  { name: '朱慈煜', fatherId: fathers.xizong, note: '悼怀太子·明熹宗子', highlightRole: 'heir' },
  { name: '朱慈炅', fatherId: fathers.xizong, note: '献怀太子·明熹宗子', highlightRole: 'heir' },

  // 庄烈帝诸子、诸女
  { name: '朱慈烜', fatherId: fathers.zhuanglie, note: '怀王·明思宗子' },
  { name: '朱慈焕', fatherId: fathers.zhuanglie, note: '悼灵王·明思宗子' },
  { name: '坤仪公主', gender: 'female', fatherId: fathers.zhuanglie, note: '明思宗女，母周皇后，追谥' },
  { name: '长平公主', gender: 'female', fatherId: fathers.zhuanglie, note: '明思宗女，城陷断左臂，顺治二年卒' },
  { name: '昭仁公主', gender: 'female', fatherId: fathers.zhuanglie, note: '明思宗女，城陷遇害' },

  // 太祖诸女（补足《明史·公主传》所列直接有载的十四位）
  { name: '临安公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖长女' },
  { name: '崇宁公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '汝宁公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '怀庆公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '大名公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '福清公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '寿春公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '南康公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '永嘉公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '含山公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '汝阳公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },
  { name: '宝庆公主', gender: 'female', fatherId: fathers.taizu, note: '明太祖女' },

  // 太祖诸藩世系（《明史》卷116—118）
  // 秦藩
  { name: '朱尚炳', fatherName: '朱樉', note: '秦隐王·樉子' },
  { name: '朱志堩', fatherName: '朱尚炳', note: '秦僖王·尚炳子' },
  { name: '朱志均', fatherName: '朱尚炳', note: '秦怀王·志堩庶兄' },
  { name: '朱志𡐤', fatherName: '朱尚炳', note: '秦康王·志均弟' },
  { name: '朱公锡', fatherName: '朱志𡐤', note: '秦惠王' },
  { name: '朱诚泳', fatherName: '朱公锡', note: '秦简王' },
  // 晋藩
  { name: '朱济熹', fatherName: '朱棡', note: '晋定王·棡子' },
  { name: '朱济熿', fatherName: '朱棡', note: '平阳王·济熹弟' },
  { name: '朱济炫', fatherName: '朱棡', note: '庆成王·济熹弟' },
  { name: '朱美圭', fatherName: '朱济熹', note: '平阳王·济熹子，后封世子' },
  // 周藩
  { name: '朱有炖', fatherName: '朱橚', note: '周宪王·橚子' },
  { name: '朱有㷲', fatherName: '朱橚', note: '汝南王·橚子' },
  { name: '朱有爝', fatherName: '朱橚', note: '周简王·橚子' },
  { name: '朱子厚', fatherName: '朱有爝', note: '周靖王·有爝子' },
  { name: '朱子防', fatherName: '朱有爝', note: '周懿王·子厚弟' },
  { name: '朱同镳', fatherName: '朱子防', note: '周惠王·子防子' },
  // 楚藩
  { name: '朱孟烷', fatherName: '朱桢', note: '楚庄王·桢子' },
  { name: '朱季堄', fatherName: '朱孟烷', note: '楚宪王·孟烷子' },
  { name: '朱季埱', fatherName: '朱孟烷', note: '楚康王·季堄弟' },
  // 鲁藩
  { name: '朱肇𪸩', fatherName: '朱檀', note: '鲁靖王·檀子' },
  { name: '朱泰堪', fatherName: '朱肇𪸩', note: '鲁惠王·肇𪸩子' },
  { name: '朱阳铸', fatherName: '朱泰堪', note: '鲁庄王·泰堪子' },
  { name: '朱当潨', fatherName: '朱阳铸', note: '鲁世子·阳铸子，先卒' },
  { name: '朱健杙', fatherName: '朱当潨', note: '鲁世孙·当潨子，先卒' },
  { name: '朱观𤊟', fatherName: '朱健杙', note: '鲁端王·健杙子' },
  { name: '朱颐坦', fatherName: '朱观𤊟', note: '鲁恭王·观𤊟子' },
  { name: '朱寿𨰜', fatherName: '朱颐坦', note: '鲁世子·颐坦子，先卒' },
  { name: '朱寿铮', fatherName: '朱颐坦', note: '鲁敬王·寿𨰜弟' },
  { name: '朱寿𬭎', fatherName: '朱颐坦', note: '鲁宪王·寿铮弟' },
  { name: '朱寿镛', fatherName: '朱颐坦', note: '鲁肃王·寿𬭎弟' },
  { name: '朱以派', fatherName: '朱寿镛', note: '鲁王·寿镛子，崇祯末被执死' },
  { name: '朱以海', fatherName: '朱寿镛', note: '鲁王·寿镛子，南明鲁监国' },
  { name: '朱当冱', fatherName: '朱阳铸', note: '归善王·阳铸幼子' },
  // 蜀藩
  { name: '朱悦熑', fatherName: '朱椿', note: '蜀世子·椿子，先卒' },
  { name: '朱友堉', fatherName: '朱悦熑', note: '蜀靖王·悦熑子' },
  { name: '朱友𪤅', fatherName: '朱悦熑', note: '蜀僖王·友堉弟' },
  { name: '朱悦爠', fatherName: '朱椿', note: '华阳王·椿子' },
  { name: '朱悦焌', fatherName: '朱椿', note: '崇宁王·椿子' },
  // 代藩
  { name: '朱逊煓', fatherName: '朱桂', note: '代世子·桂子，先卒' },
  { name: '朱逊炓', fatherName: '朱桂', note: '代府宗王·桂子' },
  { name: '朱逊煜', fatherName: '朱桂', note: '代府宗王·桂子' },
  // 肃藩
  { name: '朱瞻焰', fatherName: '朱楧', note: '肃康王·楧子' },
  { name: '朱禄埤', fatherName: '朱瞻焰', note: '肃简王·瞻焰子' },
  { name: '朱贡𫓽', fatherName: '朱禄埤', note: '肃恭王·禄埤子' },
  { name: '朱真淤', fatherName: '朱贡𫓽', note: '肃世子·贡𫓽子，先卒' },
  { name: '朱弼桓', fatherName: '朱真淤', note: '肃长孙·真淤子，先卒' },
  { name: '朱弼桄', fatherName: '朱真淤', note: '肃定王·弼桓弟' },
  // 辽藩
  { name: '朱贵烚', fatherName: '朱植', note: '长阳王·植子，初嗣辽王后被废' },
  { name: '朱贵燮', fatherName: '朱植', note: '远安王·植庶子' },
  { name: '朱贵煊', fatherName: '朱植', note: '巴东王·植庶子' },
  // 庆藩
  { name: '朱秩煃', fatherName: '朱栴', note: '庆康王·栴子' },
  { name: '朱邃塀', fatherName: '朱秩煃', note: '庆庄王·秩煃子' },
  { name: '朱置錖', fatherName: '朱邃塀', note: '庆恭王·邃塀子' },
  { name: '朱台浤', fatherName: '朱置錖', note: '庆定王·置錖子' },
  { name: '朱鼒𬃊', fatherName: '朱台浤', note: '庆世子·台浤子' },
  { name: '朱鼒枋', fatherName: '朱台浤', note: '庆惠王·鼒𬃊弟' },
  // 宁藩
  { name: '朱盘烒', fatherName: '朱权', note: '宁世子·权子，先卒' },
  { name: '朱奠培', fatherName: '朱盘烒', note: '宁靖王·盘烒子' },
  { name: '朱奠壏', fatherName: '朱盘烒', note: '弋阳王·奠培弟' },
  { name: '朱觐钧', fatherName: '朱奠培', note: '宁康王·奠培子' },
  { name: '朱宸濠', fatherName: '朱觐钧', note: '宁王·觐钧子，正德间起兵被废' },
  // 岷藩
  { name: '朱徽焲', fatherName: '朱楩', note: '岷世子·楩子' },
  { name: '朱徽揉', fatherName: '朱楩', note: '岷恭王·楩子' },
  { name: '朱徽煠', fatherName: '朱楩', note: '广通王·徽揉弟' },
  { name: '朱徽焟', fatherName: '朱楩', note: '阳宗王·徽揉弟' },
  { name: '朱音哲', fatherName: '朱徽揉', note: '岷顺王·徽揉子' },
  { name: '朱膺铺', fatherName: '朱徽揉', note: '安昌王·音哲弟' },
  { name: '朱膺鉟', fatherName: '朱音哲', note: '岷简王·音哲子' },
  { name: '朱彦汰', fatherName: '朱膺鉟', note: '岷靖王·膺鉟子' },
  { name: '朱彦泥', fatherName: '朱膺鉟', note: '南安王·彦汰弟' },
  { name: '朱誉荣', fatherName: '朱彦汰', note: '岷康王·彦汰子' },
  { name: '朱誉桔', fatherName: '朱彦汰', note: '善化王·誉荣弟' },
  { name: '朱定燿', fatherName: '朱誉荣', note: '岷宪王·誉荣子' },
  // 韩藩
  { name: '朱冲𤊨', fatherName: '朱松', note: '韩恭王·松子' },
  { name: '朱冲秋', fatherName: '朱松', note: '襄陵王·冲𤊨弟' },
  { name: '朱冲烌', fatherName: '朱松', note: '乐平王·冲𤊨弟' },
  { name: '朱范圯', fatherName: '朱冲𤊨', note: '韩怀王·冲𤊨子' },
  // 沈藩
  { name: '朱佶焞', fatherName: '朱模', note: '沈康王·模子' },
  { name: '朱幼峃', fatherName: '朱佶焞', note: '沈庄王·佶焞子' },
  { name: '朱诠钲', fatherName: '朱幼峃', note: '沈恭王·幼峃子' },
  // 唐藩（世系另见太祖诸子二十三）
  { name: '朱琼烃', fatherName: '朱桱', note: '唐靖王·桱子' },
  { name: '朱芝垝', fatherName: '朱琼炟', note: '三城王·芝址弟' },
  { name: '朱芝𤬪', fatherName: '朱琼炟', note: '荡阴王·芝址弟' },
  { name: '朱芝垠', fatherName: '朱琼炟', note: '承休王·宪王继妃焦氏子' },
  // 伊藩
  { name: '朱颙炔', fatherName: '朱㰘', note: '伊简王·㰘子' },
  // 郢藩郡主
  { name: '光化郡主', gender: 'female', fatherName: '朱栋', note: '郢靖王女' },
  { name: '谷城郡主', gender: 'female', fatherName: '朱栋', note: '郢靖王女' },
  { name: '南漳郡主', gender: 'female', fatherName: '朱栋', note: '郢靖王女' },
]

function cloneSamplePublication(): PublicationData {
  return JSON.parse(JSON.stringify(samplePublication)) as PublicationData
}

function createMingClanSample(): PublicationData {
  const publication = cloneSamplePublication()
  const people = publication.people
  const families = publication.families

  const nextNumber = (ids: string[], prefix: string): number =>
    ids.reduce((max, id) => {
      const value = Number(id.slice(prefix.length))
      return id.startsWith(prefix) && Number.isFinite(value) ? Math.max(max, value) : max
    }, 0) + 1

  let personCounter = nextNumber(Object.keys(people), 'p')
  let familyCounter = nextNumber(Object.keys(families), 'f')

  for (const member of clanMembers) {
    if (
      Object.values(people).some(person => person.name === member.name && person.gender === (member.gender ?? 'male'))
    ) {
      continue
    }

    const fatherId = member.fatherId ?? Object.values(people).find(person => person.name === member.fatherName)?.id
    if (!fatherId) throw new Error(`明朝藩王范本找不到父节点：${member.fatherName ?? member.fatherId ?? member.name}`)
    const father = people[fatherId]
    if (!father) throw new Error(`明朝藩王范本找不到父节点：${fatherId}`)

    const id = `p${personCounter++}`
    people[id] = {
      id,
      name: member.name,
      gender: member.gender ?? 'male',
      death: '不详',
      deceased: true,
      highlightRole: member.highlightRole,
      clan: '朱明宗室 · 凤阳朱氏帝系',
      note: member.note,
    }

    let family = member.motherId
      ? Object.values(families).find(
          item => item.adults.includes(fatherId) && item.adults.includes(member.motherId as string),
        )
      : Object.values(families).find(item => item.adults.length === 1 && item.adults[0] === fatherId)

    if (!family) {
      const idFamily = `f${familyCounter++}`
      families[idFamily] = {
        id: idFamily,
        adults: member.motherId ? [fatherId, member.motherId] : [fatherId],
        children: [],
      }
      family = families[idFamily]
    }

    family.children.push(id)
  }

  publication.title = '明代藩王世系图'
  publication.subtitle =
    '以明朝帝系为骨架，补录《明史》诸王传所载太祖诸藩及其世系传承，兼收皇子、公主与宗室藩王，呈现明代藩府的立国、承袭与分封关系。'
  publication.info = {
    description:
      '明代藩王世系谱系图，保留太祖至崇祯十六帝及南明四帝，并补入《明史》诸王传、公主传所载皇子、皇女、宗王、郡主，以及秦、晋、周、楚、鲁、蜀、代、肃、辽、庆、宁、岷、韩、沈、唐等主要藩府的世系传承。生卒年未详者不臆补年份，母系仅在有明确记载时记录，无子和封除者按史实保留。',
    ancestralOrigin: '安徽凤阳',
    hallName: '凤阳朱氏 · 明皇室',
    revisionNotes:
      '据《明史》本纪、卷116—120诸王传、卷121公主传及卷149世宗至庄烈帝诸子整理。藩府世系以诸王传中明确的父子、兄弟、承袭记载挂接；生僻字或史料仅存封号、姓名残缺者不臆造，部分无名早夭子女未增列。各人名下仅记可核实的父系及有明确出处的母系。',
  }

  return publication
}

export const mingClanSample: PublicationData = createMingClanSample()
