package com.genealogy.server.gedcom;

import com.genealogy.server.types.FamilyUnit;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.PublicationInfo;

import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * GEDCOM 5.5 导出器
 *
 * 从归源 PublicationData 生成标准 GEDCOM 文本
 */
public class GedcomExporter {

    /**
     * 导出 GEDCOM 文本到输出流
     */
    public void export(PublicationData data, OutputStream output) {
        PrintWriter w = new PrintWriter(new OutputStreamWriter(output, StandardCharsets.UTF_8), true);

        // Header
        w.println("0 HEAD");
        w.println("1 SOUR GUIYUAN");
        w.println("2 VERS 1.0");
        w.println("1 DEST GEDCOM");
        w.println("1 DATE " + LocalDateTime.now().format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)).toUpperCase(Locale.ENGLISH));
        w.println("1 GEDC");
        w.println("2 VERS 5.5");
        w.println("2 FORM LINEAGE-LINKED");
        w.println("1 CHAR UTF-8");
        writeHeadText(w, "_TITLE", data.title());
        writeHeadText(w, "_SUBTITLE", data.subtitle());
        PublicationInfo info = data.info();
        if (info != null) {
            writeHeadText(w, "_HALL", info.hallName());
            writeHeadText(w, "_ORIGIN", info.ancestralOrigin());
            writeHeadText(w, "_MOTTO", info.familyMotto());
            writeHeadText(w, "_DESC", info.description());
            writeHeadText(w, "_REVNOTE", info.revisionNotes());
        }

        // 构建 ID 映射：归源 personId → GEDCOM @I{n}@
        Map<String, String> personIdToGedId = new HashMap<>();
        Map<String, String> familyIdToGedId = new HashMap<>();

        int indiCounter = 0;
        for (String personId : data.people().keySet()) {
            personIdToGedId.put(personId, "I" + (++indiCounter));
        }

        int famCounter = 0;
        for (String familyId : data.families().keySet()) {
            familyIdToGedId.put(familyId, "F" + (++famCounter));
        }
        String focusFamilyGedId = familyIdToGedId.get(data.focusFamilyId());
        if (focusFamilyGedId != null) w.println("1 _FOCUS @" + focusFamilyGedId + "@");

        // Reverse indices keep exports proportional to the number of family links.
        Map<String, List<String>> personAsAdult = new HashMap<>();
        Map<String, List<String>> personAsChild = new HashMap<>();

        for (var entry : data.families().entrySet()) {
            String gedFamId = familyIdToGedId.get(entry.getKey());
            FamilyUnit fam = entry.getValue();
            for (String adultId : fam.adults()) {
                personAsAdult.computeIfAbsent(adultId, k -> new java.util.ArrayList<>()).add(gedFamId);
            }
            for (String childId : fam.children()) {
                personAsChild.computeIfAbsent(childId, k -> new java.util.ArrayList<>()).add(entry.getKey());
            }
        }

        // 输出 INDI 记录
        for (var entry : data.people().entrySet()) {
            String personId = entry.getKey();
            Person p = entry.getValue();
            String gedId = personIdToGedId.get(personId);

            w.println("0 @" + gedId + "@ INDI");
            if (p.name() != null && !p.name().isBlank()) {
                w.println("1 NAME " + sanitizeSingleLine(p.name()));
                // GEDCOM 的 NAME 会被斜杠/空白清理改写，原名另存以保证原样往返。
                String gedcomName = p.name().replace("/", "").replaceAll("\\s+", " ").trim();
                if (!gedcomName.equals(p.name())) w.println("1 _NAME " + encodeName(p.name()));
            }

            String sex = switch (p.gender() != null ? p.gender() : "unknown") {
                case "male" -> "M";
                case "female" -> "F";
                default -> "U";
            };
            w.println("1 SEX " + sex);

            // 只有年份时把年份写成 DATE（GEDCOM 允许不完整日期），但用 _BYEARONLY 标记
            // 它由结构化年份合成，避免导入时把 birth 伪造成 "1898"。
            boolean birthYearOnly = (p.birth() == null || p.birth().isBlank()) && p.birthYear() != null;
            String birthDate = p.birth() != null && !p.birth().isBlank() ? p.birth()
                    : birthYearOnly ? p.birthYear().toString() : null;
            if (birthDate != null || p.birthCalendar() != null) {
                w.println("1 BIRT");
                if (birthDate != null) w.println("2 DATE " + sanitizeSingleLine(birthDate));
                if (p.birthCalendar() != null) w.println("2 _CAL " + sanitizeSingleLine(p.birthCalendar()));
            }
            if (p.birthYear() != null) w.println("1 _BYEAR " + p.birthYear());
            if (p.birth() != null && !p.birth().isBlank() && p.birthYear() == null) w.println("1 _BYEAR NONE");
            if (birthYearOnly) w.println("1 _BYEARONLY Y");

            // 用自定义标记保留归源的显式生存状态；第三方仍可按标准 DEAT 解析。
            boolean deceased = Boolean.TRUE.equals(p.deceased());
            w.println("1 _DECEASED " + (deceased ? "Y" : "N"));
            boolean deathYearOnly = (p.death() == null || p.death().isBlank()) && p.deathYear() != null;
            String deathDate = p.death() != null && !p.death().isBlank() ? p.death()
                    : deathYearOnly ? p.deathYear().toString() : null;
            if (deceased || deathDate != null || p.deathCalendar() != null) {
                w.println("1 DEAT");
                if (deathDate != null) w.println("2 DATE " + sanitizeSingleLine(deathDate));
                if (p.deathCalendar() != null) w.println("2 _CAL " + sanitizeSingleLine(p.deathCalendar()));
                if (deathYearOnly) w.println("1 _DYEARONLY Y");
            }
            if (p.deathYear() != null) w.println("1 _DYEAR " + p.deathYear());
            if (p.death() != null && !p.death().isBlank() && p.deathYear() == null) w.println("1 _DYEAR NONE");

            // 头衔/辈分
            if (p.titleName() != null && !p.titleName().isBlank()) {
                w.println("1 TITL " + sanitizeSingleLine(p.titleName()));
            }

            // 堂号
            if (p.clan() != null && !p.clan().isBlank()) {
                w.println("1 _CLAN " + sanitizeSingleLine(p.clan()));
            }

            // 归源专有字段：GEDCOM 5.5 无对应标准标签，用 `_` 前缀自定义标签承载。
            // 第三方软件会忽略这些标签，本系统自身可 100% 往返。
            if (p.age() != null && !p.age().isBlank()) {
                w.println("1 _AGE " + sanitizeSingleLine(p.age()));
            }
            if (p.highlightRole() != null && !p.highlightRole().isBlank()) {
                w.println("1 _HIGHLIGHT " + sanitizeSingleLine(p.highlightRole()));
            }
            // 不导出数据库本地挂载关系与私有照片地址；GEDCOM 只承载可移植的人物/家庭数据。

            // 备注
            if (p.note() != null && !p.note().isBlank()) {
                // 多行备注用 CONT
                String[] noteLines = p.note().replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
                w.println("1 NOTE " + escapeAt(noteLines[0]));
                for (int i = 1; i < noteLines.length; i++) {
                    w.println("2 CONT " + escapeAt(noteLines[i]));
                }
            }

            // FAMS（作为配偶的家庭）
            for (String famGedId : personAsAdult.getOrDefault(personId, List.of())) {
                w.println("1 FAMS @" + famGedId + "@");
            }

            // FAMC (including this child's relation to each family).
            for (String familyId : personAsChild.getOrDefault(personId, List.of())) {
                FamilyUnit family = data.families().get(familyId);
                String famGedId = familyIdToGedId.get(familyId);
                w.println("1 FAMC @" + famGedId + "@");
                String relation = family.childRelations().get(personId);
                if (relation != null) {
                    switch (relation) {
                        case "adoptive" -> w.println("2 PEDI adopted");
                        case "foster" -> w.println("2 PEDI foster");
                        default -> w.println("2 _REL " + sanitizeSingleLine(relation));
                    }
                }
                if (familyId.equals(p.primaryParentFamilyId())) w.println("2 _PRIMARY Y");
            }
        }

        // 输出 FAM 记录
        for (var entry : data.families().entrySet()) {
            String familyId = entry.getKey();
            FamilyUnit fam = entry.getValue();
            String gedFamId = familyIdToGedId.get(familyId);

            w.println("0 @" + gedFamId + "@ FAM");
            if (fam.branchMode() != null) w.println("1 _BRANCH " + sanitizeSingleLine(fam.branchMode()));

            // adults[0] = HUSB, adults[1] = WIFE；若超过 2 位成人，按性别继续输出以保持与 FAMS 对称
            for (int i = 0; i < fam.adults().size(); i++) {
                String adultId = fam.adults().get(i);
                String adultGedId = personIdToGedId.get(adultId);
                if (adultGedId == null) continue;
                String tag;
                if (i == 0) {
                    tag = "HUSB";
                } else if (i == 1) {
                    tag = "WIFE";
                } else {
                    Person adult = data.people().get(adultId);
                    tag = (adult != null && "female".equals(adult.gender())) ? "WIFE" : "HUSB";
                }
                w.println("1 " + tag + " @" + adultGedId + "@");
                String role = fam.adultRelations().get(adultId);
                if (role != null) w.println("2 _ROLE " + sanitizeSingleLine(role));
            }

            for (String childId : fam.children()) {
                String childGedId = personIdToGedId.get(childId);
                if (childGedId != null) w.println("1 CHIL @" + childGedId + "@");
            }
        }

        // Trailer
        w.println("0 TRLR");
        w.flush();
        if (w.checkError()) {
            throw new IllegalStateException("GEDCOM 导出写入输出流失败");
        }
    }

    private void writeHeadText(PrintWriter writer, String tag, String value) {
        if (value != null && !value.isBlank()) writer.println("1 " + tag + " " + sanitizeSingleLine(value));
    }

    private String sanitizeSingleLine(String value) {
        return escapeAt(value.replace("\r\n", " ").replace("\r", " ").replace("\n", " "));
    }

    private String encodeName(String value) {
        return escapeAt(value.replace("\\", "\\\\")
                .replace("\r\n", "\\n").replace("\r", "\\n").replace("\n", "\\n"));
    }

    private String escapeAt(String value) {
        return value.replace("@", "@@");
    }
}
