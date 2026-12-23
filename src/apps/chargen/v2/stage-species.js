export class SpeciesStage extends BaseCharacterCreationStage
{
    static DEFAULT_OPTIONS = 
        {
            tag: "form",
            classes : ["species", "wfrp4e"],
            window : {
                title : "WH.CharacterCreation.Stage",
                contentClasses : ["standard-form"],
                frame: false,
                positioned: false
            },
            position : {
            },
            actions : {
                rollSpecies: this._onRollSpecies,
                chooseSpecies: this._onChooseSpecies,
                chooseSubspecies: this._onChooseSubspecies
            }
        };

    static PARTS = {
        species : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages/species.hbs", scrollable: ["", ".species-roll", ".subspecies", ".species-card"]},
        result : {
            template : "systems/wfrp4e/templates/apps/chargen/v2/stage-result.hbs"
          }
    };

    constructor(...args)
    {
        super(...args)
        this._table = game.wfrp4e.tables.findTable("species");

        if (!this._table)
        {
            ui.notifications.error("CHARGEN.ERROR.SpeciesTable", {localize: true, permanent: true})
            throw new Error (game.i18n.localize("CHARGEN.ERROR.SpeciesTable"))
        }
    }

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        context.table = this._table;
        context.rolledSpecies = await fromUuid(this.data.rolled);
        context.chosenSpecies = await fromUuid(this.data.chosen);
        context.chosenSubspecies = await fromUuid(this.data.subspecies);
        
        context.activeSpecies = await this.activeSpecies;
        context.speciesItem = await (await this.speciesItem)?.system.compileSpecies();
        context.speciesSkills = context.speciesItem?.system.skills.list.join(", ")
        context.speciesTalents = context.speciesItem?.system.talents.choices.textDisplay;
        context.speciesCard = await this._prepareSpeciesCard(context.speciesItem);
        context.speciesArt = await this._speciesArt();

        context.subspeciesAvailable = await this.getSubspecies(context.activeSpecies);

        context.buttons = [{ type: "submit", label: "Submit Stage" }];
        return context;
    }

    /**
     * Display data for the species card: characteristics strip and talent list
     */
    async _prepareSpeciesCard(species)
    {
        if (!species)
        {
            return null;
        }
        let config = game.wfrp4e.config;

        let characteristics = Object.entries(species.system.characteristics).map(([key, value]) => ({
            abbrev: game.i18n.localize(config.characteristicsAbbrev[key]),
            label: game.i18n.localize(config.characteristics[key]),
            base: value.base,
            formula: value.formula
        }));

        // One entry per top level talent (an OR group stays as one entry), linked to the talent items
        let choices = species.system.talents.choices;
        let root = choices.structure;
        let entries = (root?.type == "and" ? root.options : [root]).filter(i => i);
        let talents = entries.map(entry => `<li>${choices._displayOptions(entry, {links: true})}</li>`).join("");

        talents = talents ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(talents, {relativeTo: species}) : "";

        return {characteristics, talents};
    }

    /**
     * Artwork shown next to the species card: the species item's own image, or the parent species'
     * image when a subspecies only has a default icon. Nothing when neither has real art.
     */
    async _speciesArt()
    {
        let isDefault = img => !img || img == Item.implementation.DEFAULT_ICON || ["icons/svg/item-bag.svg", "icons/svg/mystery-man.svg", "blank.png"].some(i => img.includes(i));
        let species = await this.speciesItem;
        for (let item of [species, await species?.system.subspeciesOf?.document])
        {
            if (item && !isDefault(item.img))
            {
                return item.img;
            }
        }
    }

    async _preparePartContext(partId, context, options) {
        await super._preparePartContext(partId, context, options);
        if (partId == "result")
        {
          context.label = "Species";
          context.result = (await this.activeSpecies)?.name;
          context.xp = this._computeXP();
        }
        return context;
    }

    _computeXP()
    {
        if (!this.data.chosen || this.data.chosen == this.data.rolled)
        {
            return 20
        }
        else if (this.data.chosen)
        {
            return 0
        }
    }

    // Chosen or rolled species, chosen preempts rolled
    get activeSpecies()
    {
        return this.data.chosen ? fromUuid(this.data.chosen) : fromUuid(this.data.rolled);
    }

    // The actual item that will be added to the actor
    get speciesItem()
    {
        if (this.data.subspecies)
        {
            return fromUuid(this.data.subspecies)
        }
        else 
        {
            return this.activeSpecies
        }
    }
    
    async getStageResults(formData) 
    {
        await super.getStageResults(formData);


        // A subspecies is merged with its parent species
        let species = (await (await this.speciesItem).system.compileSpecies()).toObject();
        return {
            items: [species],
            "system.details.experience.total" : this._computeXP(),
            "system.details.move.value" : species.system.movement,
            "system.status.fate.value" : species.system.fate,
            "system.status.resilience.value" : species.system.resilience

        }
    }

    async _preResultSubmission()
    {
        if (!this.data.chosen || this.data.chosen == this.data.rolled)
        {
            this.updateMessage("Rolled", {rolled : (await this.activeSpecies).name})
        }
        else if (this.data.chosen)
        {
            this.updateMessage("Chose", {chosen : (await this.activeSpecies).name})
        }
    }

    async validateSubmit()
    {
        await super.validateSubmit();
        if (!(await this.activeSpecies))
        {
            throw this.error("NoSpecies")
        }
    }

    async getSubspecies(species)
    {
        if (!species)
        {
            return [];
        }
        let parentSpecies = species.system.subspeciesOf.document || species;
        let allSpecies = await warhammer.utility.findAllItems("species", null, true, ["system.subspeciesOf"]);

        return allSpecies.filter(i => i.system.subspeciesOf.id == parentSpecies.id);
    }

    static async _onRollSpecies(ev, target)
    {
        let roll = await this._table.roll();
        let document = await fromUuid(roll.results[0].documentUuid);
        if (!this.data.rolled && document)
        {
            this.data.rolled = document.uuid;
            this.data.roll = roll.roll.total;
            this.render({force: true});
        }
        else if (!document)
        {
            throw this.error("SpeciesDocument", {name: roll.results[0].name})
        }
        else 
        {
            throw this.error("SpeciesAlreadyRolled")
        }
    }

    static async _onChooseSpecies(ev, target)
    {

        let uuid = target.closest("[data-uuid]").dataset.uuid;

        // A subspecies only applies to the species it belongs to
        if (uuid != (await this.activeSpecies)?.uuid)
        {
            delete this.data.subspecies;
        }

        // If chosen a species you rolled, don't consider it chosen
        if (uuid == this.data.rolled)
        {
            delete this.data.chosen;
            this.render({force: true});
            return;
        }

        let document = await fromUuid(uuid);

        if (!document)
        {
            throw new Error(game.i18n.localize("CHARGEN.ERROR."))
        }
        else 
        {
            this.data.chosen = document.uuid
            this.render({force: true});
        }
    }

    static async _onChooseSubspecies(ev, target)
    {

        let uuid = target.closest("[data-uuid]").dataset.uuid;
        // Clicking the selected subspecies again returns to the base species
        if (this.data.subspecies == uuid)
        {
            delete this.data.subspecies;
        }
        else
        {
            this.data.subspecies = uuid;
        }
        this.render({force: true});
    }
}





