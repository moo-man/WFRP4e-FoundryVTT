
export default class EngagementTracker {

    static _clearing = false;
    static _disengaging = new Set();

    static get setting() {
        return game.settings.get("wfrp4e", "autoEngaged");
    }

    static get engagements() {
        return game.combat?.getFlag("wfrp4e", "engagements") || {};
    }

    static keyOf(actor) {
        return actor.token?.id ?? actor.getActiveTokens(true, true)[0]?.id ?? actor.id;
    }

    static resolve(key, combat = game.combat) {
        let token = combat?.scene?.tokens.get(key) ?? canvas.scene?.tokens.get(key);
        return token?.actor ?? game.actors.get(key);
    }

    /**
     * Mark two actors as engaged with each other and apply the Engaged condition to both.
     */
    static async engage(attacker, defender) {
        if (!this.setting || !game.combat?.active) return;

        let engagements = foundry.utils.deepClone(this.engagements);

        let attackerKey = this.keyOf(attacker);
        let defenderKey = this.keyOf(defender);

        if (!engagements[attackerKey]) engagements[attackerKey] = [];
        if (!engagements[defenderKey]) engagements[defenderKey] = [];

        if (!engagements[attackerKey].includes(defenderKey))
            engagements[attackerKey].push(defenderKey);
        if (!engagements[defenderKey].includes(attackerKey))
            engagements[defenderKey].push(attackerKey);

        await game.combat.setFlag("wfrp4e", "engagements", engagements);

        if (!attacker.hasCondition("engaged"))
            await attacker.addCondition("engaged");
        if (!defender.hasCondition("engaged"))
            await defender.addCondition("engaged");
    }

    /**
     * Remove an actor from all engagement tracking and cascade:
     * any former partner left with no remaining engagements also loses Engaged.
     *
     * @param {Actor} actor
     * @param {object} options
     * @param {boolean} options.suppressConditionRemoval  True when the Engaged condition is already
     *   being deleted (e.g. called from deleteActiveEffect), so we skip the removeCondition call.
     */
    static async disengage(actor, {suppressConditionRemoval = false} = {}) {
        if (!this.setting || !game.combat?.active) return;
        let key = this.keyOf(actor);
        if (this._disengaging.has(key)) return;

        this._disengaging.add(key);
        try {
            let engagements = foundry.utils.deepClone(this.engagements);
            let partners = engagements[key] || [];

            // Compute filtered partner lists upfront — used for both flag update and cascade check.
            let filteredLists = {};
            for (let partnerId of partners) {
                filteredLists[partnerId] = (engagements[partnerId] || []).filter(id => id != key);
            }

            // Update flags: explicitly delete actor's entry and overwrite partner arrays.
            // setFlag merges into the existing object — without the -=key prefix the deleted
            // actor entry would be preserved server-side, causing stale engagements.
            let flagUpdate = {};
            flagUpdate[`flags.wfrp4e.engagements.-=${key}`] = null;
            for (let [partnerId, filtered] of Object.entries(filteredLists)) {
                flagUpdate[`flags.wfrp4e.engagements.${partnerId}`] = filtered;
            }
            await game.combat.update(flagUpdate);

            if (!suppressConditionRemoval && actor.hasCondition("engaged")) {
                await actor.removeCondition("engaged");
            }

            // Partners with no remaining engagements lose the condition
            for (let partnerId of partners) {
                let partner = this.resolve(partnerId);
                if (!partner) continue;
                if ((filteredLists[partnerId]?.length ?? 0) == 0 && partner.hasCondition("engaged")) {
                    this._disengaging.add(partnerId);
                    try {
                        await partner.removeCondition("engaged");
                    } finally {
                        this._disengaging.delete(partnerId);
                    }
                }
            }
        } finally {
            this._disengaging.delete(key);
        }
    }

    /**
     * Flee: disengage the actor (same cascade logic as disengage).
     */
    static async flee(actor) {
        await this.disengage(actor);
    }

    /**
     * Called when combat ends — strip all tracked Engaged conditions.
     * Receives the combat document from CombatHelpers.endCombat.
     */
    static async clearAll(combat) {
        if (!game.user.isUniqueGM) return;
        if (!game.settings.get("wfrp4e", "autoEngaged")) return;

        EngagementTracker._clearing = true;
        try {
            let engagements = combat.getFlag("wfrp4e", "engagements") || {};
            for (let key of Object.keys(engagements)) {
                let actor = this.resolve(key, combat);
                if (actor?.hasCondition("engaged")) {
                    await actor.removeCondition("engaged");
                }
            }
        } finally {
            EngagementTracker._clearing = false;
        }
    }
}
