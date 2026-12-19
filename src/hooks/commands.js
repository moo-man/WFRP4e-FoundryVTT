import CharGenWfrp4e from "../apps/chargen/char-gen.js";
import MarketWFRP4e from "../apps/market-wfrp4e.js";
import NameGenWfrp from "../apps/name-gen.js";
import TravelDistanceWFRP4e from "../apps/travel-distance-wfrp4e.js";
import { CorruptionMessageModel } from "../model/message/corruption.js";
import { CreditMessageModel } from "../model/message/credit.js";
import { PsychMessageModel } from "../model/message/psych.js";
import { PayMessageModel } from "../model/message/pay.js";
import { XPMessageModel } from "../model/message/xp.js";
import WFRP_Tables from "../system/tables-wfrp4e.js";
import WFRP_Utility from "../system/utility-wfrp4e.js";


export default function () {
  /**
   * Init function loads tables, registers settings, and loads templates
   */
  Hooks.once("setup", () => {
    game.wfrp4e.commands = new ChatCommands({
      table : {
        description: `${game.i18n.localize("CHAT.CommandLine.Help.Table.Description")}`,
        args : ["table", "modifier", "column"],
        defaultArg : "table",
        examples : "<br><span font-family:'monospaced'</span>/table critarm</span><br><span font-family:'monospaced'</span>/table mutatephys modifier=20 column=khorne</span>",
        callback: (table, modifier, column) => WFRP_Tables.handleTableCommand(table, {modifier, column})
      },
      pay: {
        description: `${game.i18n.localize("CHAT.CommandLine.Help.Pay.Description")}`,
        notes: `${game.i18n.localize("CHAT.CommandLine.Help.Pay.Notes")}`,
        args: ["amount", "for", "target"],
        defaultArg: "amount",
        examples : `${game.i18n.localize("CHAT.CommandLine.Help.Pay.Examples")}`,
        callback: (amount, product, target) => PayMessageModel.handlePayCommand(amount, { target, product })
      },
      credit : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Credit.Description")}`,
        args : ["amount", "mode", "split", "target", "reason"],
        defaultArg : "amount",
        examples : `${game.i18n.localize("CHAT.CommandLine.Help.Credit.Examples")}`,
        notes : `${game.i18n.localize("CHAT.CommandLine.Help.Credit.Notes")}`,
        callback : (amount, mode, split, target, reason) => CreditMessageModel.handleCreditCommand(amount, mode, {split, target, reason})
      },
      char: {
        description: `${game.i18n.localize("CHAT.CommandLine.Help.Char.Description")}`,
        args: [],
        callback: () => CharGenWfrp4e.start()
      },
      cond : {
        description: `${game.i18n.localize("CHAT.CommandLine.Help.Condition.Description")}`,
        args : ["condition"],
        defaultArg: "condition",
        callback: (condition) => {
                // Only one argument possible [1]: condition to lookup
                let conditionInput = condition.toLowerCase();
                // Don't require spelling, match the closest condition to the input
                let closest = WFRP_Utility.matchClosest( game.wfrp4e.config.conditions, conditionInput);
                if (! game.wfrp4e.config.conditionDescriptions) {
                  ui.notifications.error("No content found");
                  return false
                }
                let description =  game.wfrp4e.config.conditionDescriptions[closest];
                let name =  game.wfrp4e.config.conditions[closest];

                // Create message and return false to not display user input of `/cond`
                ChatMessage.create({content : `<p><strong>${name}</strong></p>${description}`});
        }
      },
      prop : {
        description: `${game.i18n.localize("CHAT.CommandLine.Help.Property.Description")}`,
        args : ["property"],
        defaultArg : "property",
        callback : (property) => {
          let propertyInput = property;
          let allProperties = game.wfrp4e.utility.allProperties();
          let closest = WFRP_Utility.matchClosest( game.wfrp4e.utility.allProperties(), propertyInput);
    
          let description = game.wfrp4e.config.qualityDescriptions[closest] || game.wfrp4e.config.flawDescriptions[closest];
          let name =  allProperties[closest];
    
          ChatMessage.create({content : `<p><strong>${name}</strong></p>${description}`});
          
        }
      },
      name : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Name.Description")}`,
        notes : `${game.i18n.localize("CHAT.CommandLine.Help.Name.Notes")}`,
        args : ["gender", "species"],
        defaultArg : "gender",
        callback : (gender, species) => {
          // Call generator class to create name, create message, return false to not display user input of `/name`
          let name = NameGenWfrp.generateName({ species, gender });
          ChatMessage.create(WFRP_Utility.chatDataSetup(name, "selfroll"));
        }
      },
      avail : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Avail.Description")}`,
        args : ["rarity", "size", "modifier"],
        defaultArg : "rarity",
        examples: `${game.i18n.localize("CHAT.CommandLine.Help.Avail.Examples")}`,
        callback : (rarity, size, modifier) => {
    
          // Call generator class to start the test, create message, send to chat, return false to not display user input of `/avail`
          MarketWFRP4e.testForAvailability({ settlement : size, rarity, modifier });
        }
      },
      corruption : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Corruption.Description")}`,
        args : ["strength", "skill", "source"],
        defaultArg : "strength",
        callback: (strength, skill, source) => {
          CorruptionMessageModel.handleCorruptionCommand(strength, skill, source);
        }
      },
      fear : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Fear.Description")}`,
        args : ["rating", "source"],
        defaultArg : "rating",
        callback: (rating, source) => {
          PsychMessageModel.handleFearCommand(rating, source);
        }
      },
      terror : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Fear.Description")}`,
        args : ["rating", "source"],
        defaultArg : "rating",
        callback: (rating, source) => {
          PsychMessageModel.handleTerrorCommand(rating, source);
        }
      },
      exp : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Exp.Description")}`,
        args : ["amount", "reason"],
        defaultArg : "amount",
        callback: (amount, reason) => {
          XPMessageModel.handleXPCommand(amount, reason);
        }
      },
      travel : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Travel.Description")}`,
        args : ["from", "to"],
        defaultArg : "from",
        callback: (from, to) => {
          TravelDistanceWFRP4e.displayTravelDistance(from, to);
        }
      },
      trade : {
        description : `${game.i18n.localize("CHAT.CommandLine.Help.Trade.Description")}`,
        args : [],
        callback: () => {
          game.wfrp4e.trade.attemptBuy();
        }
      }
    })
  })
}