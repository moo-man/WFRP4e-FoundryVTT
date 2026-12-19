import { StandardActorModel } from "./standard";
let fields = foundry.data.fields;

export class CreatureModel extends StandardActorModel 
{
    static preventItemTypes = [];

    static defineSchema() 
    {
        let schema = super.defineSchema();
        // deprecated
        schema.excludedTraits = new fields.ArrayField(new fields.StringField())
        schema.optional = new fields.EmbeddedDataField(DocumentReferenceListModel)
        return schema;
    }

    _addModelProperties()
    {
        this.optional.relative = this.parent.items;
    }
}

