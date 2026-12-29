package com.genealogy.server.gedcom;

import com.genealogy.server.gedcom.GedcomRecord.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.*;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;

/**
 * GEDCOM 5.5 解析器 — 状态机逐行解析
 *
 * 设计要点：
 * 1. 流式逐行解析，不将整个文件加载到内存（支持大文件）
 * 2. 容错处理：跳过未知标签、容忍格式偏差
 * 3. 编码自适应：检测 BOM / CHARSET 声明，回退 UTF-8
 */
public class GedcomParser {

    private static final Logger log = LoggerFactory.getLogger(GedcomParser.class);

    /**
     * 从输入流解析 GEDCOM 文本
     */
    public ParseResult parse(InputStream input) throws IOException {
        ParseResult result = new ParseResult();
        HeaderBuilder header = new HeaderBuilder();
        boolean inHead = false;

        BufferedInputStream bis = new BufferedInputStream(input, 8192);
        Charset charset = detectCharset(bis);
        BufferedReader reader = new BufferedReader(new InputStreamReader(bis, charset), 8192);

        PersonBuilder currentPerson = null;
        FamilyBuilder currentFamily = null;

        // 追踪 level-1 上下文（BIRT/DEAT 需要区分其子标签 DATE/PLAC 属于哪个父标签）
        String level1Context = null; // "BIRT" / "DEAT" / null

        // 追踪上一个需要多行拼接的 StringBuilder
        StringBuilder continuationTarget = null;

        String line;
        int lineNum = 0;
        final int MAX_LINES = 200_000;
        final int MAX_RECORDS = 20_000;
        java.util.Set<String> seenPersonIds = new java.util.HashSet<>();
        java.util.Set<String> seenFamilyIds = new java.util.HashSet<>();

        while ((line = reader.readLine()) != null) {
            lineNum++;
            if (lineNum > MAX_LINES) {
                throw new IllegalArgumentException("GEDCOM 文件行数超过上限 (" + MAX_LINES + ")");
            }
            if (seenPersonIds.size() > MAX_RECORDS || seenFamilyIds.size() > MAX_RECORDS) {
                throw new IllegalArgumentException("GEDCOM 记录数超过上限 (" + MAX_RECORDS + ")");
            }
            // 只去掉行首缩进，保留值末尾空格以支持自定义 `_NAME` 的往返。
            line = line.stripLeading();
            if (line.isBlank()) continue;

            GedcomLine parsed;
            try {
                parsed = parseLine(line, lineNum);
            } catch (GedcomParseException e) {
                result.warnings().add("行 " + lineNum + ": " + e.getMessage());
                continue;
            }
            if (parsed == null) continue;

            int level = parsed.level;

            // CONT/CONC 处理：拼接多行文本到上一个标签的值
            if ("CONT".equals(parsed.tag) || "CONC".equals(parsed.tag)) {
                if (continuationTarget != null) {
                    String val = parsed.value != null ? unescapeAt(parsed.value) : "";
                    if ("CONT".equals(parsed.tag)) {
                        continuationTarget.append("\n").append(val);
                    } else {
                        continuationTarget.append(val);
                    }
                }
                continue;
            }
            continuationTarget = null;

            // Level 0: 新的顶层记录
            if (level == 0) {
                // 保存前一个记录
                if (currentPerson != null) result.persons().add(currentPerson.build());
                if (currentFamily != null) result.families().add(currentFamily.build());
                currentPerson = null;
                currentFamily = null;
                level1Context = null;
                inHead = "HEAD".equals(parsed.tag);

                if (inHead || "TRLR".equals(parsed.tag)) {
                    if ("TRLR".equals(parsed.tag)) {
                        String trailing;
                        while ((trailing = reader.readLine()) != null) {
                            if (!trailing.trim().isEmpty()) {
                                result.warnings().add("第 " + lineNum + " 行 0 TRLR 之后仍有未解析数据，已截断");
                                break;
                            }
                        }
                        break;
                    }
                    continue;
                }

                if ("INDI".equals(parsed.tag) && parsed.id != null) {
                    if (!seenPersonIds.add(parsed.id)) {
                        result.warnings().add("第 " + lineNum + " 行存在重复人物 ID @" + parsed.id + "@，可能导致关系覆盖");
                    }
                    currentPerson = new PersonBuilder();
                    currentPerson.id = parsed.id;
                } else if ("FAM".equals(parsed.tag) && parsed.id != null) {
                    if (!seenFamilyIds.add(parsed.id)) {
                        result.warnings().add("第 " + lineNum + " 行存在重复家庭 ID @" + parsed.id + "@");
                    }
                    currentFamily = new FamilyBuilder();
                    currentFamily.id = parsed.id;
                }
                continue;
            }

            // Level 1: 记录上下文
            if (level == 1) {
                level1Context = null; // 重置
            }

            if (inHead) {
                if (level == 1) applyHeadTag(header, parsed);
                continue;
            }

            // 处理 INDI 子标签
            if (currentPerson != null) {
                continuationTarget = applyPersonTag(currentPerson, parsed, level1Context);
                if (level == 1) {
                    level1Context = parsed.tag; // 记录 level-1 标签
                }
                continue;
            }

            // 处理 FAM 子标签
            if (currentFamily != null) {
                continuationTarget = applyFamilyTag(currentFamily, parsed);
                continue;
            }
        }

        // 保存最后一个记录
        if (currentPerson != null) result.persons().add(currentPerson.build());
        if (currentFamily != null) result.families().add(currentFamily.build());

        // FAMC may appear before or after its FAM record; attach pedigrees after parsing.
        java.util.Map<String, GedcomFamily> familiesById = new java.util.HashMap<>();
        java.util.Map<String, java.util.Set<String>> childSetsByFamilyId = new java.util.HashMap<>();
        for (GedcomFamily family : result.families()) {
            familiesById.put(family.id(), family);
            childSetsByFamilyId.put(family.id(), new java.util.LinkedHashSet<>(family.childrenIds()));
        }
        for (GedcomPerson person : result.persons()) {
            for (String familyId : person.familyChildIds()) {
                GedcomFamily family = familiesById.get(familyId);
                if (family == null) continue;
                java.util.Set<String> childSet = childSetsByFamilyId.get(familyId);
                if (childSet.add(person.id())) family.childrenIds().add(person.id());
                String relation = person.familyChildRelations().get(familyId);
                if (relation != null) family.childRelations().put(person.id(), relation);
            }
        }

        log.info("GEDCOM 解析完成: {} 个人物, {} 个家庭, {} 条警告",
            result.persons().size(), result.families().size(), result.warnings().size());

        return new ParseResult(result.persons(), result.families(), result.warnings(), header.build());
    }

    /**
     * 自动检测字符编码
     * 优先级：BOM > GEDCOM HEAD 中的 CHAR 标签 > 默认 UTF-8
     */
    private Charset detectCharset(BufferedInputStream bis) throws IOException {
        bis.mark(8192);
        byte[] bomBuf = new byte[3];
        int bytesRead = 0;
        int b;
        while (bytesRead < 3 && (b = bis.read()) != -1) {
            bomBuf[bytesRead++] = (byte) b;
        }

        if (bytesRead >= 3 && (bomBuf[0] & 0xFF) == 0xEF && (bomBuf[1] & 0xFF) == 0xBB && (bomBuf[2] & 0xFF) == 0xBF) {
            bis.reset(); bis.skip(3);
            return StandardCharsets.UTF_8;
        }
        if (bytesRead >= 2 && (bomBuf[0] & 0xFF) == 0xFF && (bomBuf[1] & 0xFF) == 0xFE) {
            bis.reset(); bis.skip(2);
            return StandardCharsets.UTF_16LE;
        }
        if (bytesRead >= 2 && (bomBuf[0] & 0xFF) == 0xFE && (bomBuf[1] & 0xFF) == 0xFF) {
            bis.reset(); bis.skip(2);
            return StandardCharsets.UTF_16BE;
        }

        bis.reset();
        byte[] buf = new byte[4096];
        int len = bis.read(buf);
        bis.reset();

        if (len > 0) {
            String head = new String(buf, 0, Math.min(len, 4096), StandardCharsets.US_ASCII);
            int charIdx = head.indexOf("CHAR ");
            if (charIdx >= 0) {
                int valueStart = charIdx + 5;
                int valueEnd = head.indexOf('\n', valueStart);
                if (valueEnd < 0) valueEnd = head.indexOf('\r', valueStart);
                if (valueEnd < 0) valueEnd = Math.min(valueStart + 20, head.length());
                String charsetValue = head.substring(valueStart, valueEnd).trim().toUpperCase();
                return switch (charsetValue) {
                    case "UTF-8", "UTF8" -> StandardCharsets.UTF_8;
                    case "ASCII", "ANSEL" -> StandardCharsets.US_ASCII;
                    case "UNICODE" -> StandardCharsets.UTF_16;
                    case "GBK", "GB2312", "GB18030" -> java.nio.charset.Charset.forName("GB18030");
                    default -> StandardCharsets.UTF_8;
                };
            }
        }
        return StandardCharsets.UTF_8;
    }

    /**
     * 解析一行 GEDCOM 文本：LEVEL [ID] TAG [VALUE]
     */
    private GedcomLine parseLine(String line, int lineNum) throws GedcomParseException {
        if (line.startsWith("//") || line.startsWith("#")) return null;
        int len = line.length();
        int i = 0;
        while (i < len && !Character.isWhitespace(line.charAt(i))) i++;
        if (i == 0 || i >= len) return null;

        int level;
        try {
            level = Integer.parseInt(line.substring(0, i));
        } catch (NumberFormatException e) {
            throw new GedcomParseException("无效的层级号: " + line.substring(0, i));
        }

        while (i < len && Character.isWhitespace(line.charAt(i))) i++;
        if (i >= len) return null;
        int secondStart = i;
        while (i < len && !Character.isWhitespace(line.charAt(i))) i++;
        String second = line.substring(secondStart, i);

        String id = null;
        String tag;
        String value = null;

        if (second.startsWith("@") && second.endsWith("@")) {
            id = second;
            while (i < len && Character.isWhitespace(line.charAt(i))) i++;
            if (i >= len) return null;
            int tagStart = i;
            while (i < len && !Character.isWhitespace(line.charAt(i))) i++;
            tag = line.substring(tagStart, i);
            if (i < len) {
                // 仅跳过标签后单个分隔空白，保留值内部的所有空格
                value = line.substring(i + 1);
            }
        } else {
            tag = second;
            if (i < len) {
                value = line.substring(i + 1);
            }
        }

        return new GedcomLine(level, id, tag, value);
    }

    private void applyHeadTag(HeaderBuilder header, GedcomLine line) {
        String value = unescapeAt(line.value);
        switch (line.tag) {
            case "_TITLE" -> header.title = value;
            case "_SUBTITLE" -> header.subtitle = value;
            case "_HALL" -> header.hallName = value;
            case "_ORIGIN" -> header.ancestralOrigin = value;
            case "_MOTTO" -> header.familyMotto = value;
            case "_DESC" -> header.description = value;
            case "_REVNOTE" -> header.revisionNotes = value;
            case "_FOCUS" -> header.focusFamilyId = value;
            default -> { }
        }
    }

    private String unescapeAt(String value) {
        return value == null ? null : value.replace("@@", "@");
    }

    /**
     * 将 level-1 标签应用到正在构建的人物记录
     * @param level1Context 当前 level-1 标签（用于 level-2 子标签的上下文判断）
     * @return 如果需要多行拼接，返回对应的 StringBuilder
     */
    private StringBuilder applyPersonTag(PersonBuilder person, GedcomLine line, String level1Context) {
        String tag = line.tag;
        String value = line.value;

        if (line.level == 1) {
            return switch (tag) {
                case "NAME" -> {
                    person.name = cleanName(value);
                    yield null;
                }
                case "SEX" -> {
                    if (value != null) {
                        person.sex = switch (value.trim().toUpperCase()) {
                            case "M" -> "M";
                            case "F" -> "F";
                            default -> "U";
                        };
                    }
                    yield null;
                }
                case "BIRT" -> null; // level-2 子标签在下一轮处理
                case "DEAT" -> {
                    person.deceased = true;
                    yield null;
                }
                case "NOTE" -> {
                    person.note = unescapeAt(value);
                    person.noteBuilder = new StringBuilder(person.note != null ? person.note : "");
                    yield person.noteBuilder;
                }
                case "TITL" -> {
                    person.titleName = unescapeAt(value);
                    yield null;
                }
                case "_CLAN" -> {
                    person.clan = unescapeAt(value);
                    yield null;
                }
                case "FAMS" -> {
                    if (value != null) person.familySpouseIds.add(value.trim());
                    yield null;
                }
                case "FAMC" -> {
                    person.currentChildFamilyId = value != null ? value.trim() : null;
                    if (person.currentChildFamilyId != null) person.familyChildIds.add(person.currentChildFamilyId);
                    yield null;
                }
                default -> {
                    // `_` 前缀是 GEDCOM 5.5 允许的自定义标签；第三方软件会忽略，
                    // 本系统用它承载标准标签表达不了的字段。
                    if (tag != null && tag.startsWith("_") && !tag.equals("_CAL")) {
                        person.customTags.put(tag, unescapeAt(value));
                    }
                    yield null;
                }
            };
        }

        // Level 2: BIRT/DEAT 的子标签
        if (line.level == 2 && level1Context != null) {
            if ("BIRT".equals(level1Context)) {
                switch (tag) {
                    case "DATE" -> person.birthDate = unescapeAt(value);
                    case "PLAC" -> person.birthPlace = unescapeAt(value);
                    case "_CAL" -> person.birthCalendar = unescapeAt(value);
                }
            } else if ("DEAT".equals(level1Context)) {
                switch (tag) {
                    case "DATE" -> person.deathDate = unescapeAt(value);
                    case "PLAC" -> person.deathPlace = unescapeAt(value);
                    case "_CAL" -> person.deathCalendar = unescapeAt(value);
                }
            } else if ("FAMC".equals(level1Context) && person.currentChildFamilyId != null) {
                switch (tag) {
                    case "PEDI" -> {
                        String pedigree = unescapeAt(value);
                        if ("adopted".equalsIgnoreCase(pedigree)) pedigree = "adoptive";
                        if (pedigree != null && !"birth".equalsIgnoreCase(pedigree)) {
                            person.familyChildRelations.put(person.currentChildFamilyId, pedigree);
                        }
                    }
                    case "_REL" -> person.familyChildRelations.put(person.currentChildFamilyId, unescapeAt(value));
                    case "_PRIMARY" -> {
                        if ("Y".equalsIgnoreCase(value)) person.primaryParentFamilyId = person.currentChildFamilyId;
                    }
                    default -> { }
                }
            }
        }

        return null;
    }

    /** Apply FAM tags, retaining every adult in GEDCOM order. */
    private StringBuilder applyFamilyTag(FamilyBuilder family, GedcomLine line) {
        if (line.level == 2) {
            if ("_ROLE".equals(line.tag) && family.lastAdultId != null && line.value != null) {
                family.adultRelations.put(family.lastAdultId, unescapeAt(line.value));
            }
            return null;
        }
        if (line.level != 1) return null;
        family.lastAdultId = null;

        return switch (line.tag) {
            case "HUSB" -> {
                String id = line.value != null ? line.value.trim() : null;
                if (family.husbandId == null) family.husbandId = id;
                if (id != null) family.adultIds.add(id);
                family.lastAdultId = id;
                yield null;
            }
            case "WIFE" -> {
                String id = line.value != null ? line.value.trim() : null;
                if (family.wifeId == null) family.wifeId = id;
                if (id != null) family.adultIds.add(id);
                family.lastAdultId = id;
                yield null;
            }
            case "CHIL" -> {
                if (line.value != null) family.childrenIds.add(line.value.trim());
                yield null;
            }
            case "_BRANCH" -> {
                family.branchMode = unescapeAt(line.value);
                yield null;
            }
            case "NOTE" -> {
                family.note = unescapeAt(line.value);
                family.noteBuilder = new StringBuilder(family.note != null ? family.note : "");
                yield family.noteBuilder;
            }
            default -> null;
        };
    }

    /**
     * 清理 GEDCOM 姓名
     * GEDCOM 格式：Given /Surname/ → 取消斜杠，中文名直接使用
     */
    private String cleanName(String rawName) {
        if (rawName == null) return null;
        String name = unescapeAt(rawName).trim().replaceAll("/", "").replaceAll("\\s+", " ").trim();
        return name.isEmpty() ? null : name;
    }

    private record GedcomLine(int level, String id, String tag, String value) {}

    private static class GedcomParseException extends Exception {
        GedcomParseException(String message) { super(message); }
    }
}
