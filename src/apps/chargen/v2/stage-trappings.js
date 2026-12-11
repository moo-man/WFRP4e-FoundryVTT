import WFRP_Utility from "../../../system/utility-wfrp4e";

export class TrappingsStage extends BaseCharacterCreationStage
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
              chooseTrappings: this._onChooseTrappings,
              rollIncome: this._onRollIncome,
              openTrapping: this._onOpenTrapping,
              removeTrapping: this._onRemoveTrapping,
              setMissing: this._onSetMissing,
              browseTrappings: this._onBrowseTrappings
            },
            dragDrop: [{ dropSelector: ".added-trappings" }]
        };

    static PARTS = {
        trappings : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages/trappings.hbs", scrollable: [".trapping-lists", ".trapping-side"]},
    };

    handleStageArgs({species, career})
    {
        this.data.career = new Item.implementation(career);

        // Class trappings come from config as a comma separated string of names
        let classStrings = game.wfrp4e.config.classTrappings[this.data.career.system.class.value]?.split(",").map(i => i.trim()).filter(i => i) || [];
        this.data.classTrappings = this._resolveNames(classStrings);

        // Career trappings are a ChoiceModel: resolve straight away unless there is a choice to make
        this.data.hasChoices = this.data.career.system.trappings.hasChoices;
        this.data.careerTrappings = this.data.hasChoices ? [] : this._resolveCareerOptions();
        this.data.careerChosen = !this.data.hasChoices;

        this.data.missingChoices = {};
        this.data.added = [];
        this.data.income = null;
    }

    async getStageResults(formData)
    {
        await super.getStageResults(formData);
        let items = [];
        for (let entry of this._allEntries())
        {
            if (entry.document)
            {
                items.push(entry.document.toObject?.() || entry.document);
            }
            else if (this.data.missingChoices[entry.key] != "remove")
            {
                items.push({name: entry.name, img: "systems/wfrp4e/icons/blank.png", type: "trapping", system: {trappingType: {value: "misc"}, encumbrance: {value: 0}, quantity: {value: 1}}});
            }
        }
        items = items.concat(this.data.added.map(i => i.data));
        if (this.data.income?.item)
        {
            items.push(this.data.income.item);
        }
        return {items};
    }

    async validateSubmit()
    {
        await super.validateSubmit();
        if (!this.data.careerChosen)
        {
            throw this.error("TrappingsNotChosen");
        }
        if (!this.data.income)
        {
            throw this.error("IncomeNotRolled");
        }
    }

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        this.data.classTrappings = await this.data.classTrappings;
        this.data.careerTrappings = await this.data.careerTrappings;

        let tile = (entry) => ({
          key: entry.key,
          name: entry.name,
          img: entry.document?.img || "systems/wfrp4e/icons/blank.png",
          openable: !!entry.document?.uuid
        });
        context.classTrappings = this.data.classTrappings.filter(e => e.document).map(tile);
        context.careerTrappings = this.data.careerTrappings.filter(e => e.document).map(tile);
        context.missing = this._allEntries().filter(e => !e.document).map(e => ({
          key: e.key,
          name: e.name,
          keep: this.data.missingChoices[e.key] != "remove",
          remove: this.data.missingChoices[e.key] == "remove"
        }));
        context.added = this.data.added.map((a, index) => ({index, name: a.data.name, img: a.data.img, openable: !!a.uuid}));
        context.income = this.data.income;
        return context;
    }

    _allEntries()
    {
      return (this.data.classTrappings || []).concat(this.data.careerTrappings || []);
    }

    /**
     * Look up trapping names in the world and compendiums. Names that are not found are kept as missing entries.
     */
    async _resolveNames(names, prefix = "class")
    {
      return Promise.all(names.map(async (name, i) => ({
        key: `${prefix}-${i}`,
        name,
        document: await WFRP_Utility.find(name, game.wfrp4e.config.trappingItems)
      })));
    }

    /**
     * Resolve every option of a career trapping ChoiceModel that has no choices (all options are given)
     */
    async _resolveCareerOptions()
    {
      let choices = this.data.career.system.trappings;
      let entries = [];
      for (let [i, option] of choices.options.entries())
      {
        if (option.type == "placeholder" || !option.documentId)
        {
          entries.push(...(await this._resolveNames([option.name], `career-${i}`)));
        }
        else
        {
          entries.push({key: `career-${i}`, name: option.name, document: await choices.getOptionDocument(option.id, this.data.career)});
        }
      }
      return entries;
    }

    serializeData()
    {
      let saved = super.serializeData();
      if (this.data.hasChoices && Array.isArray(this.data.careerTrappings))
      {
        saved.chosenTrappings = this.data.careerTrappings.map(e => ({
          key: e.key,
          name: e.name,
          uuid: e.document?.uuid || null,
          data: (e.document && !e.document.uuid) ? (e.document.toObject?.() || e.document) : null
        }));
      }
      return saved;
    }

    restoreData(saved)
    {
      super.restoreData(saved);
      let chosen = this.data.chosenTrappings;
      delete this.data.chosenTrappings;
      if (chosen)
      {
        this.data.careerTrappings = Promise.all(chosen.map(async e => ({
          key: e.key,
          name: e.name,
          document: e.uuid ? await fromUuid(e.uuid) : (e.data ? new Item.implementation(e.data) : null)
        })));
      }
    }

    static async _onChooseTrappings(ev, target)
    {
      let chosen = await this.data.career.system.trappings.promptDecision(this.data.career);
      if (!chosen?.length)
      {
        return;
      }
      let entries = [];
      for (let [i, document] of chosen.entries())
      {
        // Placeholder options come back as plain data with only a name; look them up like any other name
        if (document instanceof foundry.abstract.Document)
        {
          entries.push({key: `career-${i}`, name: document.name, document});
        }
        else
        {
          entries.push(...(await this._resolveNames([document.name], `career-${i}`)));
        }
      }
      this.data.careerTrappings = entries;
      this.data.careerChosen = true;
      this.data.missingChoices = Object.fromEntries(Object.entries(this.data.missingChoices).filter(([key]) => !key.startsWith("career")));
      this.render({force: true});
    }

    static async _onRollIncome()
    {
      this.data.income = await game.wfrp4e.market.rollIncome(this.data.career);
      this.render({force: true});
    }

    static async _onOpenTrapping(ev, target)
    {
      let document;
      if (target.dataset.index != undefined)
      {
        let uuid = this.data.added[Number(target.dataset.index)]?.uuid;
        document = uuid ? await fromUuid(uuid) : null;
      }
      else
      {
        document = this._allEntries().find(e => e.key == target.dataset.key)?.document;
      }
      if (document?.uuid)
      {
        document.sheet?.render(true);
      }
    }

    static _onRemoveTrapping(ev, target)
    {
      this.data.added.splice(Number(target.closest("[data-index]").dataset.index), 1);
      this.render({force: true});
    }

    static _onSetMissing(ev, target)
    {
      this.data.missingChoices[target.dataset.key] = target.dataset.choice;
      this.render({force: true});
    }

    async _onDropItem(data, ev)
    {
      let document = await Item.implementation.fromDropData(data);
      if (!document)
      {
        return;
      }
      if (this._addTrapping(document))
      {
        this.render({force: true});
      }
    }

    static async _onBrowseTrappings(ev, target)
    {
      let selected = await warhammer.apps.CompendiumBrowser.select({
        filters: {
          locked: {
            documentClass: "Item",
            types: new Set(game.wfrp4e.config.trappingItems)
          }
        },
        selection: {min: 1}
      });
      if (!selected)
      {
        return;
      }
      for (let uuid of selected)
      {
        let document = await fromUuid(uuid);
        if (document)
        {
          this._addTrapping(document);
        }
      }
      this.render({force: true});
    }

    _addTrapping(document)
    {
      if (!game.wfrp4e.config.trappingItems.includes(document.type))
      {
        ui.notifications.error(this.error("NotATrapping", {name: document.name}).message);
        return false;
      }
      this.data.added.push({uuid: document.uuid, data: document.toObject()});
      return true;
    }
}
