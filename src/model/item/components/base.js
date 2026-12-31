import { ItemUseModel5e } from "../../message/item-use";

let fields = foundry.data.fields;

 export class BaseItemModel extends BaseWarhammerItemModel 
 {

     static defineSchema() 
     {
        return {
            description : new fields.SchemaField({
                value: new fields.HTMLField()
            }),
            gmdescription : new fields.SchemaField({
                value: new fields.HTMLField()
            }),
        } 
     }

     get tags()
     {
        return new Set().add(this.parent.type);
     }

     /** @override */
     static get compendiumBrowserFilters() {
       return new Map([
         ["description", {
           label: "Description",
           type: "text",
           config: {
             keyPath: "system.description.value",
           }
         }]
       ]);
     }

     static _deriveSource(uuid) {
       const source = super._deriveSource(uuid);

       if (game.wfrp4e.config.premiumModules[source.slug])
         source.value = game.wfrp4e.config.premiumModules[source.slug];

       return source;
     }

     async _preCreate(data, options, user)
     {
        await super._preCreate(data, options, user);

        if (!data.img || data.img == "icons/svg/item-bag.svg")
        {
            this.parent.updateSource({img : "systems/wfrp4e/icons/blank.png"});
        }
     }

    get skillToUse() {
        return this.getSkillToUse(this.parent.actor)
    }

    get isMagical() {
        return false;
    }

    get DisplayName() {
      return this.parent.name;
    }

    async use(actor, {context={}, options={}}={})
    {
      if (await this.handleMomentumSpend(actor))
      {
        return this._roll(actor, {context, options});
      }
    }

    async handleMomentumSpend(actor)
    {
        if (this.spend && (this.spend.momentum && game.wfrp5e.tests) || (this.spend?.advantage && !game.wfrp5e.tests))
        {
          if (this.spend?.momentum && game.wfrp5e.tests)
          {
              if ((this.spend.skip && actor.system.status.momentum) || await actor.spend("system.status.momentum"))
              {
                if (this.spend.skip)
                {
                  ui.notifications.notify(`<strong>${this.parent.name}</strong>: Skipped Spending Momentum!`)
                }
                else 
                {
                  ui.notifications.notify(`<strong>${this.parent.name}</strong>: Spent Momentum!`)
                }
                return true;
              }
              else 
              {
                ui.notifications.error("No Momentum!");
                return false;
              }
            }
            else if (this.spend?.advantage && !game.wfrp5e.tests)
            {
              if (await actor.spend("system.status.advantage.value", this.spend.advantage))
              {
                ui.notifications.notify(`<strong>${this.parent.name}</strong>: Spent ${this.spend.advantage} Advantage!`)
                return true;
              }
              else 
              {
                ui.notifications.error("Not enough Advantage!");
                return false;
              }
            }
        }
        else
        {
          return true;
        }
    }

    async _roll(actor, {context={}, options={}}={})
    {
      if (this.test?.hasSelf)
      {
        return this.test.setup(actor, this.parent, {context, options});
      }
      else
      {
        ItemUseModel5e.create({item: this.parent, actor: actor || this.parent.actor});
      }
    }

    /** @override */
    getAvoidTestData()
    {
        return this.getTestModel().target;
    }

    // Some models may not use a root level test property, so should be able to be overridden 
    getTestModel()
    {
      return this.test;
    }

  /**
   * Sometimes a weapon isn't being used by its owning actor (namely: vehicles)
   * So the simple getter BaseItemModel#skillToUse isn't sufficient, we need to provide
   * an actor to use their skills instead
   * 
   * @abstract
   * @param {Object} actor Actor whose skills are being used
   */
    getSkillToUse(actor)
    {
        
    }


    async expandData(htmlOptions) {
        htmlOptions.async = true;
        const data = this.parent.toObject().system;
        data.properties = [];
        data.other = [];
        data.description.value = data.description.value || "";
        data.description.value = await foundry.applications.ux.TextEditor.implementation.enrichHTML(data.description.value, htmlOptions);
        data.manualScripts = this.parent.manualScripts;
        data.independentEffects = this.parent.testIndependentEffects
        return data;
      }

    /**
     * @abstract
     */
    chatData()
    {
        
    } 

    // If an item effect is disabled it should still transfer to the actor, so that it's visibly disabled
    shouldTransferEffect() 
    {
        return !this.isOptional;
    }

    get isOptional()
    {
      if (this.parent.actor)
      {
        return !!this.parent.actor.system.optional?.has({id: this.parent.id});
      }
    }
 }