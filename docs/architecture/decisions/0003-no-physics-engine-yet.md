# ADR 0003: No physics engine yet; mechanical interaction uses constraints and snap points

Status: Accepted. Date: cycle 2.

## Context

The brief asks for grabbing, moving, rotating, placing and cable behaviour. Full rigid-body physics is one way to do this. It is also the most expensive one, and it adds a second source of truth next to the electrical model. The brief requires that visuals never disagree with the model, and that physics be used only where it is needed.

## Decision

- No physics engine is installed in the product.
- Object placement uses **snap points and constraints** defined by the model (for example, a board sits in a holder slot; a probe lead is anchored to an element id).
- Cables are modelled as **spline or polyline geometry with two endpoints**, each endpoint bound to a connector id. No cable physics.
- Rapier (Apache-2.0, `@dimforge/rapier3d-compat` 0.21.0 verified in the registry) is the **candidate** if a lesson needs contact dynamics, such as a drawer that must stop against a stop or a lever with a spring. Jolt (MIT) is the alternative.

## Why

- Electrical state is the source of truth. Rigid-body physics would add motion that has no electrical meaning.
- Physics for appearance is not an educational gain. The brief asks for physical interaction that matches the model.
- Snap and constraint rules are testable as pure functions, which is required for the PCB and workshop tests.

## Consequences

- The 3D bench has no motion beyond camera rotation and probe placement.
- Adding Rapier later requires a measured case, a Windows check and a bundle-size record.

## Evidence

- Registry checks of Rapier, cannon-es, Jolt and Ammo.js (see the master register §11).
- No physics test exists in the product; none is claimed.
