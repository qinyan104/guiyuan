package com.genealogy.server.types;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;

/** Non-object upserts were historically ignored by the patch merger and writer. */
public final class FamilyUnitDeserializer extends JsonDeserializer<FamilyUnit> {
    @Override
    public FamilyUnit deserialize(JsonParser parser, DeserializationContext context) throws IOException {
        JsonNode node = parser.getCodec().readTree(parser);
        if (!node.isObject()) return null;
        return new FamilyUnit(
                text(node.get("id"), context),
                context.readTreeAsValue(node.get("adults"), context.getTypeFactory()
                        .constructCollectionType(ArrayList.class, String.class)),
                context.readTreeAsValue(node.get("children"), context.getTypeFactory()
                        .constructCollectionType(ArrayList.class, String.class)),
                text(node.get("branchMode"), context),
                context.readTreeAsValue(node.get("childRelations"), context.getTypeFactory()
                        .constructMapType(LinkedHashMap.class, String.class, String.class)),
                context.readTreeAsValue(node.get("adultRelations"), context.getTypeFactory()
                        .constructMapType(LinkedHashMap.class, String.class, String.class)));
    }

    private String text(JsonNode node, DeserializationContext context) throws IOException {
        return node == null || node.isNull() ? null : context.readTreeAsValue(node, String.class);
    }
}
